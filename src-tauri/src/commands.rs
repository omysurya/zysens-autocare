use std::time::Duration;

use obd_core::demo::DemoTransport;
use obd_core::hex::to_hex;
use obd_core::pid;
use obd_core::probe::{detect_adapters, DetectedAdapter};
use obd_core::transport::{list_serial_ports as ports, SerialPortEntry, TcpTransport, Transport};
use obd_core::{ConnectionInfo, Elm327, Error, FreezeFrame};
use serde::{Deserialize, Serialize};
use tauri::State;
use tauri_plugin_blec::models::{AdapterState, ScanFilter};

use crate::ble::BleTransport;
use crate::i18n::tr;
use crate::state::AppState;

#[derive(Debug, Deserialize)]
#[serde(tag = "kind", rename_all = "lowercase")]
pub enum TransportConfig {
    Ble { address: String },
    Wifi { host: String, port: u16 },
    Serial { path: String, baud: u32 },
    Demo {
        /// "motor" for the motorcycle simulation; anything else is a car.
        #[serde(default)]
        vehicle: Option<String>,
    },
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Sample {
    pub pid: String,
    pub value: f64,
    /// Raw hex bytes when no decode formula exists for the PID.
    pub raw: Option<String>,
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct DtcReport {
    pub stored: Vec<String>,
    pub pending: Vec<String>,
    pub permanent: Vec<String>,
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct BleDeviceInfo {
    pub address: String,
    pub name: String,
    pub rssi: Option<i16>,
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct SerialPortInfo {
    pub path: String,
    pub kind: String,
    pub label: String,
    pub vid: Option<u16>,
    pub pid: Option<u16>,
}

fn localize_error(lang: &str, error: obd_core::Error) -> String {
    match error {
        obd_core::Error::Io(detail) => tr(lang, "adapter_io", &[("detail", detail.to_string())]),
        obd_core::Error::Timeout(command) => tr(lang, "adapter_timeout", &[("cmd", command)]),
        obd_core::Error::Adapter(code) => tr(lang, &code, &[]),
    }
}

fn detail(error: impl std::fmt::Display) -> String {
    error.to_string()
}

#[tauri::command]
pub fn set_language(state: State<'_, AppState>, lang: String) -> Result<(), String> {
    state.set_lang(&lang);
    Ok(())
}

#[tauri::command]
pub async fn connect(
    state: State<'_, AppState>,
    config: TransportConfig,
    protocol: Option<String>,
) -> Result<ConnectionInfo, String> {
    let state = state.inner().clone();
    let lang = state.lang();
    let join_lang = lang.clone();
    tauri::async_runtime::spawn_blocking(move || -> Result<ConnectionInfo, String> {
        let (transport, mode, target) = build_transport(config, &lang)?;
        let elm = Elm327::init_with_protocol(transport, mode, target, protocol.as_deref())
            .map_err(|error| localize_error(&lang, error))?;
        let info = elm.info();
        *state.connection.lock().unwrap() = Some(elm);
        Ok(info)
    })
    .await
    .map_err(|error| tr(&join_lang, "task_connect", &[("detail", detail(error))]))?
}

#[tauri::command(async)]
pub fn disconnect(state: State<'_, AppState>) -> Result<(), String> {
    let mut guard = state.connection.lock().unwrap();
    *guard = None;
    Ok(())
}

#[tauri::command(async)]
pub fn connection_info(state: State<'_, AppState>) -> Result<Option<ConnectionInfo>, String> {
    let guard = state.connection.lock().unwrap();
    Ok(guard.as_ref().map(Elm327::info))
}

#[tauri::command]
pub async fn read_pids(
    state: State<'_, AppState>,
    pids: Vec<String>,
) -> Result<Vec<Sample>, String> {
    let state = state.inner().clone();
    let lang = state.lang();
    let join_lang = lang.clone();
    tauri::async_runtime::spawn_blocking(move || -> Result<Vec<Sample>, String> {
        let mut guard = state.connection.lock().unwrap();
        let elm = guard
            .as_mut()
            .ok_or_else(|| tr(&lang, "not_connected_ecu", &[]))?;
        let mut samples = Vec::with_capacity(pids.len());
        let mut attempted = 0usize;
        let mut last_error = None;
        for raw in pids {
            let pid = u8::from_str_radix(raw.trim(), 16)
                .map_err(|_| tr(&lang, "pid_invalid", &[("pid", raw.clone())]))?;
            // One failed PID (bus error, slow K-line ECU) must not drop the whole
            // batch. A dead adapter (I/O error) or a batch where every PID failed
            // still reports the error so the UI can show "connection lost".
            let data = match elm.read_pid_raw(pid) {
                Ok(data) => data,
                Err(Error::Io(err)) => return Err(localize_error(&lang, Error::Io(err))),
                Err(err) => {
                    last_error = Some(err);
                    continue;
                }
            };
            attempted += 1;
            match data {
                Some(data) => {
                    let decoded = pid::decode(pid, &data).filter(|value| value.is_finite());
                    samples.push(Sample {
                        pid: format!("{pid:02X}"),
                        value: decoded.unwrap_or(0.0),
                        raw: if decoded.is_some() {
                            None
                        } else {
                            Some(to_hex(&data))
                        },
                    });
                }
                None => {}
            }
        }
        match last_error {
            Some(err) if attempted == 0 => Err(localize_error(&lang, err)),
            _ => Ok(samples),
        }
    })
    .await
    .map_err(|error| tr(&join_lang, "task_read_pid", &[("detail", detail(error))]))?
}

#[tauri::command]
pub async fn read_dtcs(state: State<'_, AppState>) -> Result<DtcReport, String> {
    let state = state.inner().clone();
    let lang = state.lang();
    let join_lang = lang.clone();
    tauri::async_runtime::spawn_blocking(move || -> Result<DtcReport, String> {
        let mut guard = state.connection.lock().unwrap();
        let elm = guard
            .as_mut()
            .ok_or_else(|| tr(&lang, "not_connected_ecu", &[]))?;
        let stored = elm.read_dtcs(0x03).map_err(|e| localize_error(&lang, e))?;
        // Older ECUs (K-line, J1850, JOBD) often reject Mode 07 / 0A with `?`.
        // Keep the stored codes instead of failing the whole report.
        let pending = elm.read_dtcs(0x07).unwrap_or_default();
        let permanent = elm.read_dtcs(0x0A).unwrap_or_default();
        Ok(DtcReport {
            stored,
            pending,
            permanent,
        })
    })
    .await
    .map_err(|error| tr(&join_lang, "task_dtc", &[("detail", detail(error))]))?
}

#[tauri::command]
pub async fn read_freeze_frame(state: State<'_, AppState>) -> Result<FreezeFrame, String> {
    let state = state.inner().clone();
    let lang = state.lang();
    let join_lang = lang.clone();
    tauri::async_runtime::spawn_blocking(move || -> Result<FreezeFrame, String> {
        let mut guard = state.connection.lock().unwrap();
        let elm = guard
            .as_mut()
            .ok_or_else(|| tr(&lang, "not_connected_ecu", &[]))?;
        elm.read_freeze_frame()
            .map_err(|error| localize_error(&lang, error))
    })
    .await
    .map_err(|error| tr(&join_lang, "task_dtc", &[("detail", detail(error))]))?
}

#[tauri::command]
pub async fn read_mode06(state: State<'_, AppState>) -> Result<Vec<String>, String> {
    let state = state.inner().clone();
    let lang = state.lang();
    let join_lang = lang.clone();
    tauri::async_runtime::spawn_blocking(move || -> Result<Vec<String>, String> {
        let mut guard = state.connection.lock().unwrap();
        let elm = guard
            .as_mut()
            .ok_or_else(|| tr(&lang, "not_connected_ecu", &[]))?;
        elm.read_mode06()
            .map_err(|error| localize_error(&lang, error))
    })
    .await
    .map_err(|error| tr(&join_lang, "task_dtc", &[("detail", detail(error))]))?
}

#[tauri::command]
pub async fn clear_dtcs(state: State<'_, AppState>) -> Result<(), String> {
    let state = state.inner().clone();
    let lang = state.lang();
    let join_lang = lang.clone();
    tauri::async_runtime::spawn_blocking(move || -> Result<(), String> {
        let mut guard = state.connection.lock().unwrap();
        let elm = guard
            .as_mut()
            .ok_or_else(|| tr(&lang, "not_connected_ecu", &[]))?;
        elm.clear_dtcs().map_err(|e| localize_error(&lang, e))
    })
    .await
    .map_err(|error| tr(&join_lang, "task_dtc", &[("detail", detail(error))]))?
}

#[tauri::command(async)]
pub fn list_serial_ports() -> Vec<SerialPortInfo> {
    ports().into_iter().map(port_info).collect()
}

fn port_info(port: SerialPortEntry) -> SerialPortInfo {
    SerialPortInfo {
        path: port.path,
        kind: port.kind,
        label: port.label,
        vid: port.vid,
        pid: port.pid,
    }
}

#[tauri::command(async)]
pub fn detect_serial_adapters() -> Vec<DetectedAdapter> {
    detect_adapters()
}

#[tauri::command]
pub async fn refresh_ecu(state: State<'_, AppState>) -> Result<ConnectionInfo, String> {
    let state = state.inner().clone();
    let lang = state.lang();
    let join_lang = lang.clone();
    tauri::async_runtime::spawn_blocking(move || -> Result<ConnectionInfo, String> {
        let mut guard = state.connection.lock().unwrap();
        let elm = guard
            .as_mut()
            .ok_or_else(|| tr(&lang, "not_connected_adapter", &[]))?;
        elm.refresh_ecu().map_err(|e| localize_error(&lang, e))
    })
    .await
    .map_err(|error| tr(&join_lang, "task_ecu", &[("detail", detail(error))]))?
}

#[tauri::command]
pub async fn scan_ble(
    state: State<'_, AppState>,
    timeout_ms: u64,
) -> Result<Vec<BleDeviceInfo>, String> {
    let lang = state.lang();
    let allowed = tauri_plugin_blec::check_permissions(true)
        .await
        .map_err(|error| tr(&lang, "ble_generic", &[("detail", detail(error))]))?;
    if !allowed {
        return Err(tr(&lang, "ble_permission_denied", &[]));
    }

    let handler = tauri_plugin_blec::get_handler()
        .map_err(|error| tr(&lang, "ble_generic", &[("detail", detail(error))]))?;
    if matches!(handler.get_adapter_state().await, AdapterState::Off) {
        let _ = tauri_plugin_blec::enable_bluetooth().await;
        return Err(tr(&lang, "ble_off", &[]));
    }

    let timeout = timeout_ms.clamp(1500, 15_000);
    let (sender, mut receiver) = tokio::sync::mpsc::channel(4);
    handler
        .discover(Some(sender), timeout, ScanFilter::None, false)
        .await
        .map_err(|error| tr(&lang, "ble_generic", &[("detail", detail(error))]))?;

    let deadline = tokio::time::Instant::now() + Duration::from_millis(timeout + 500);
    let mut latest = Vec::new();
    loop {
        let remaining = deadline.saturating_duration_since(tokio::time::Instant::now());
        if remaining.is_zero() {
            break;
        }
        match tokio::time::timeout(remaining.min(Duration::from_millis(500)), receiver.recv()).await
        {
            Ok(Some(devices)) => latest = devices,
            Ok(None) => break,
            Err(_) => {}
        }
    }
    while let Ok(devices) = receiver.try_recv() {
        latest = devices;
    }

    latest.sort_by_key(|device| std::cmp::Reverse(device.rssi.unwrap_or(i16::MIN)));
    Ok(latest
        .into_iter()
        .map(|device| BleDeviceInfo {
            address: device.address,
            name: device.name,
            rssi: device.rssi,
        })
        .collect())
}

fn build_transport(
    config: TransportConfig,
    lang: &str,
) -> Result<(Box<dyn Transport>, String, String), String> {
    match config {
        TransportConfig::Ble { address } => {
            let transport = BleTransport::connect(&address, lang)?;
            Ok((Box::new(transport), "ble".into(), address))
        }
        TransportConfig::Wifi { host, port } => {
            let transport =
                TcpTransport::connect(&host, port, Duration::from_secs(5)).map_err(|error| {
                    tr(
                        lang,
                        "wifi_failed",
                        &[
                            ("target", format!("{host}:{port}")),
                            ("detail", detail(error)),
                        ],
                    )
                })?;
            Ok((Box::new(transport), "wifi".into(), format!("{host}:{port}")))
        }
        TransportConfig::Serial { path, baud } => {
            #[cfg(not(any(target_os = "android", target_os = "ios")))]
            {
                let transport =
                    obd_core::transport::SerialTransport::open(&path, baud).map_err(|error| {
                        tr(
                            lang,
                            "serial_failed",
                            &[("target", path.clone()), ("detail", detail(error))],
                        )
                    })?;
                Ok((Box::new(transport), "serial".into(), path))
            }
            #[cfg(any(target_os = "android", target_os = "ios"))]
            {
                let _ = (path, baud);
                Err(tr(lang, "serial_mobile", &[]))
            }
        }
        TransportConfig::Demo { vehicle } => Ok((
            Box::new(DemoTransport::with_vehicle(vehicle.as_deref() == Some("motor"))),
            "demo".into(),
            tr(lang, "target_demo", &[]),
        )),
    }
}
