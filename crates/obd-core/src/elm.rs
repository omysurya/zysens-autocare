use std::thread;
use std::time::{Duration, Instant};

use serde::Serialize;

use crate::hex::{parse_hex_line, response_lines, to_hex};
use crate::pid;
use crate::transport::Transport;

/// Stable error codes. The app layer maps these to the selected UI language.
pub const ERR_ECU_NO_RESPONSE: &str = "ecu_no_response";
pub const ERR_CLEAR_REFUSED: &str = "ecu_clear_refused";
pub const ERR_ADAPTER_REJECTED: &str = "adapter_rejected";
pub const ERR_UNABLE_CONNECT: &str = "unable_to_connect";
pub const ERR_CAN_ERROR: &str = "can_error";
pub const ERR_BUS_ERROR: &str = "bus_error";
pub const ERR_STOPPED: &str = "stopped";

#[derive(Debug, thiserror::Error)]
pub enum Error {
    #[error("adapter_io: {0}")]
    Io(#[from] std::io::Error),
    #[error("adapter_timeout: {0}")]
    Timeout(String),
    #[error("adapter_error: {0}")]
    Adapter(String),
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ConnectionInfo {
    pub mode: String,
    pub target: String,
    pub elm_version: String,
    pub protocol: String,
    pub voltage: Option<f64>,
    pub vin: Option<String>,
    pub calibration_id: Option<String>,
    /// Emissions standard the ECU reports (Mode 01 PID 1C), e.g. `JOBD`.
    pub obd_standard: Option<String>,
    /// Fuel type the ECU reports (Mode 01 PID 51), e.g. `Hybrid gasoline`.
    pub fuel_type: Option<String>,
    /// `ice`, `hybrid` (HEV / PHEV) or `ev`. Drives analysis rules that
    /// assume the combustion engine is always running.
    pub powertrain: String,
    pub supported: Vec<String>,
    pub mil: bool,
    pub dtc_count: u8,
    /// False when the adapter answered but the ECU did not (ignition off).
    pub ecu_online: bool,
}

/// Snapshot the ECU stored when the first DTC was set (Mode 02, frame 0).
#[derive(Debug, Clone, Serialize, Default)]
#[serde(rename_all = "camelCase")]
pub struct FreezeFrame {
    /// DTC that triggered the snapshot.
    pub dtc: Option<String>,
    pub values: Vec<FreezeValue>,
}

#[derive(Debug, Clone, Serialize)]
pub struct FreezeValue {
    pub pid: String,
    pub value: f64,
}

pub struct Elm327 {
    transport: Box<dyn Transport>,
    mode: String,
    target: String,
    elm_version: String,
    protocol: String,
    voltage: Option<f64>,
    vin: Option<String>,
    calibration_id: Option<String>,
    obd_standard: Option<String>,
    fuel_type: Option<u8>,
    /// True when the protocol is chosen by the adapter (`ATSP0`).
    auto_protocol: bool,
    supported: Vec<u8>,
    mil: bool,
    dtc_count: u8,
    ecu_online: bool,
}

impl Elm327 {
    pub fn init(
        transport: Box<dyn Transport>,
        mode: impl Into<String>,
        target: impl Into<String>,
    ) -> Result<Self, Error> {
        Self::init_with_protocol(transport, mode, target, None)
    }

    /// Like [`Elm327::init`], optionally forcing an OBD protocol (`ATSP<n>`,
    /// n = `1`-`9` or `A`-`C`). `None` or `"0"` keeps automatic detection.
    /// Forcing helps motorcycles, where auto-search often fails on K-line.
    pub fn init_with_protocol(
        transport: Box<dyn Transport>,
        mode: impl Into<String>,
        target: impl Into<String>,
        protocol: Option<&str>,
    ) -> Result<Self, Error> {
        let chosen = normalize_protocol(protocol);
        let select = format!("ATSP{chosen}");
        let mut elm = Self {
            transport,
            mode: mode.into(),
            target: target.into(),
            elm_version: String::new(),
            protocol: String::new(),
            voltage: None,
            vin: None,
            calibration_id: None,
            obd_standard: None,
            fuel_type: None,
            auto_protocol: chosen == '0',
            supported: Vec::new(),
            mil: false,
            dtc_count: 0,
            ecu_online: false,
        };
        elm.transport.set_read_timeout(Duration::from_millis(50))?;

        // Some clones go to sleep and ignore the first reset; a bare CR wakes
        // them, then retry once before giving up.
        if elm.send_timeout("ATZ", Duration::from_secs(6)).is_err() {
            let _ = elm.send_timeout("", Duration::from_secs(1));
            elm.send_timeout("ATZ", Duration::from_secs(6))?;
        }
        thread::sleep(Duration::from_millis(300));

        // A clone that rejects one of these still usually answers the rest, so
        // do not fail the whole connection on a single refused AT command.
        // `ATAT1` (adaptive timing) needs ELM327 v1.2+; older chips answer `?`.
        for command in ["ATE0", "ATL0", "ATS0", "ATH0", "ATAT1", select.as_str()] {
            let _ = elm.send_timeout(command, Duration::from_secs(3));
        }

        elm.elm_version = elm.query_first("ATI", Duration::from_secs(3));
        elm.voltage = parse_voltage(&elm.query_first("ATRV", Duration::from_secs(3)));

        // Ignition may be off. Keep the adapter connected so the UI can show
        // its identity and offer "try again" once the ECU wakes up.
        let _ = elm.load_ecu();
        elm.protocol = elm.read_protocol();

        Ok(elm)
    }

    /// Retry the ECU handshake on an already connected adapter.
    pub fn refresh_ecu(&mut self) -> Result<ConnectionInfo, Error> {
        self.load_ecu()?;
        self.protocol = self.read_protocol();
        Ok(self.info())
    }

    fn load_ecu(&mut self) -> Result<(), Error> {
        self.supported.clear();
        self.vin = None;
        self.calibration_id = None;
        self.obd_standard = None;
        self.fuel_type = None;
        self.mil = false;
        self.dtc_count = 0;
        self.ecu_online = false;

        let mut bitmap = self.first_bitmap()?;
        self.ecu_online = true;

        let mut base = 0u8;
        loop {
            self.supported
                .extend(pid::supported_from_bitmap(&bitmap, base));
            let has_next_range = bitmap.get(3).is_some_and(|byte| byte & 0x01 != 0);
            let next_base = base.saturating_add(0x20);
            if !has_next_range || next_base > 0xA0 {
                break;
            }
            base = next_base;
            let command = format!("01{base:02X}");
            let text = self.send_timeout(&command, Duration::from_secs(4))?;
            match extract_data(&text, 0x41, base) {
                Some(data) => bitmap = data,
                None => break,
            }
        }

        if let Ok(text) = self.send_timeout("0101", Duration::from_secs(3)) {
            if let Some(data) = extract_data(&text, 0x41, 0x01) {
                self.mil = data.first().is_some_and(|byte| byte & 0x80 != 0);
                self.dtc_count = data.first().map_or(0, |byte| byte & 0x7F);
            }
        }

        // JOBD / EOBD / OBD-II label. Optional: many old ECUs do not know PID 1C.
        self.obd_standard = self
            .send_timeout("011C", Duration::from_secs(3))
            .ok()
            .and_then(|text| extract_data(&text, 0x41, 0x1C))
            .and_then(|data| data.first().copied())
            .and_then(obd_standard_label)
            .map(str::to_string);

        // Fuel type tells petrol / diesel from hybrid and electric vehicles.
        self.fuel_type = self
            .send_timeout("0151", Duration::from_secs(3))
            .ok()
            .and_then(|text| extract_data(&text, 0x41, 0x51))
            .and_then(|data| data.first().copied());

        self.vin = self
            .send_timeout("0902", Duration::from_secs(6))
            .ok()
            .and_then(|text| extract_vin(&text));
        self.calibration_id = self
            .send_timeout("0904", Duration::from_secs(6))
            .ok()
            .and_then(|text| extract_calibration_id(&text));

        Ok(())
    }

    /// Supported-PID bitmap `0100`. K-line ECUs (ISO 9141 / KWP, J1850, most
    /// pre-2008 and JOBD cars) often miss the first slow init, so retry once.
    /// If the adapter is on auto protocol and still gets nothing, try each
    /// protocol by hand with the longest timeout (`ATSTFF`): old ECUs answer
    /// slower than the adapter's automatic search allows.
    fn first_bitmap(&mut self) -> Result<Vec<u8>, Error> {
        for _ in 0..2 {
            let text = self.send_timeout("0100", Duration::from_secs(25))?;
            if let Some(data) = extract_data(&text, 0x41, 0x00) {
                return Ok(data);
            }
        }
        if self.auto_protocol {
            let _ = self.send_timeout("ATSTFF", Duration::from_secs(3));
            // K-line and J1850 first: CAN cars already succeeded in auto mode.
            for protocol in ['5', '4', '3', '2', '1', '6', '7', '8', '9'] {
                let select = format!("ATTP{protocol}");
                if self.send_timeout(&select, Duration::from_secs(3)).is_err() {
                    continue;
                }
                let Ok(text) = self.send_timeout("0100", Duration::from_secs(15)) else {
                    continue;
                };
                if let Some(data) = extract_data(&text, 0x41, 0x00) {
                    return Ok(data);
                }
            }
        }
        Err(Error::Adapter(ERR_ECU_NO_RESPONSE.into()))
    }

    /// `ATDPN` needs ELM327 v1.2+. Older chips answer `?`, so fall back to `ATDP`.
    fn read_protocol(&mut self) -> String {
        let raw = self.query_first("ATDPN", Duration::from_secs(3));
        if raw.is_empty() || raw == "?" {
            return protocol_label(&self.query_first("ATDP", Duration::from_secs(3)));
        }
        protocol_label(&raw)
    }

    fn query_first(&mut self, command: &str, timeout: Duration) -> String {
        self.send_timeout(command, timeout)
            .map(|text| first_value(&text))
            .unwrap_or_default()
    }

    pub fn info(&self) -> ConnectionInfo {
        ConnectionInfo {
            mode: self.mode.clone(),
            target: self.target.clone(),
            elm_version: self.elm_version.clone(),
            protocol: self.protocol.clone(),
            voltage: self.voltage,
            vin: self.vin.clone(),
            calibration_id: self.calibration_id.clone(),
            obd_standard: self.obd_standard.clone(),
            fuel_type: self.fuel_type.and_then(fuel_type_label).map(str::to_string),
            powertrain: powertrain(self.fuel_type, &self.supported).to_string(),
            supported: self
                .supported
                .iter()
                .map(|pid| format!("{pid:02X}"))
                .collect(),
            mil: self.mil,
            dtc_count: self.dtc_count,
            ecu_online: self.ecu_online,
        }
    }

    /// Return the raw data bytes for a Mode 01 PID, even when no formula is
    /// known. The UI can export these for deeper analysis.
    pub fn read_pid_raw(&mut self, pid: u8) -> Result<Option<Vec<u8>>, Error> {
        let command = format!("01{pid:02X}");
        let text = self.send_timeout(&command, Duration::from_secs(3))?;
        match extract_data(&text, 0x41, pid) {
            Some(data) => Ok(Some(data)),
            None => {
                check_adapter_error(&text)?;
                Ok(None)
            }
        }
    }

    pub fn read_pid(&mut self, pid: u8) -> Result<Option<f64>, Error> {
        Ok(self
            .read_pid_raw(pid)?
            .and_then(|data| pid::decode(pid, &data)))
    }

    /// On-board diagnostic test results (Mode 06), returned as hex rows.
    pub fn read_mode06(&mut self) -> Result<Vec<String>, Error> {
        let text = self.send_timeout("06", Duration::from_secs(5))?;
        check_adapter_error(&text)?;
        Ok(response_lines(&text)
            .filter_map(|line| {
                let bytes = parse_hex_line(line)?;
                (bytes.first() == Some(&0x46)).then(|| to_hex(&bytes[1..]))
            })
            .collect())
    }

    pub fn read_dtcs(&mut self, mode: u8) -> Result<Vec<String>, Error> {
        let command = format!("{mode:02X}");
        let text = self.send_timeout(&command, Duration::from_secs(3))?;
        check_adapter_error(&text)?;
        Ok(crate::dtc::parse(&text, mode + 0x40))
    }

    /// Freeze frame data (Mode 02). Empty when the ECU has none or does not
    /// support Mode 02, as on many older K-line / J1850 vehicles.
    pub fn read_freeze_frame(&mut self) -> Result<FreezeFrame, Error> {
        let mut frame = FreezeFrame::default();

        let text = self.send_timeout("020200", Duration::from_secs(3))?;
        frame.dtc = extract_data(&text, 0x42, 0x02)
            .and_then(|data| match data.as_slice() {
                [_, hi, lo, ..] if [*hi, *lo] != [0, 0] => Some(crate::dtc::format_dtc(*hi, *lo)),
                _ => None,
            });

        let text = self.send_timeout("020000", Duration::from_secs(3))?;
        let Some(bitmap) = extract_data(&text, 0x42, 0x00).filter(|data| data.len() >= 5) else {
            return Ok(frame);
        };
        for pid in pid::supported_from_bitmap(&bitmap[1..], 0x00) {
            let command = format!("02{pid:02X}00");
            let text = match self.send_timeout(&command, Duration::from_secs(3)) {
                Ok(text) => text,
                Err(Error::Io(err)) => return Err(Error::Io(err)),
                Err(_) => continue,
            };
            let value = extract_data(&text, 0x42, pid)
                .and_then(|data| pid::decode(pid, data.get(1..)?));
            if let Some(value) = value.filter(|value| value.is_finite()) {
                frame.values.push(FreezeValue {
                    pid: format!("{pid:02X}"),
                    value,
                });
            }
        }
        Ok(frame)
    }

    pub fn clear_dtcs(&mut self) -> Result<(), Error> {
        let text = self.send_timeout("04", Duration::from_secs(3))?;
        if text.contains("44") || text.contains("OK") {
            self.mil = false;
            self.dtc_count = 0;
            return Ok(());
        }
        check_adapter_error(&text)?;
        Err(Error::Adapter(ERR_CLEAR_REFUSED.into()))
    }

    pub fn read_vin(&mut self) -> Result<Option<String>, Error> {
        let text = self.send_timeout("0902", Duration::from_secs(6))?;
        let vin = extract_vin(&text);
        self.vin = vin.clone();
        Ok(vin)
    }

    fn send_timeout(&mut self, command: &str, timeout: Duration) -> Result<String, Error> {
        let mut payload = Vec::with_capacity(command.len() + 1);
        payload.extend_from_slice(command.as_bytes());
        payload.push(b'\r');
        self.transport.write_all(&payload)?;

        let deadline = Instant::now() + timeout;
        let mut response = Vec::new();
        let mut buffer = [0u8; 512];
        loop {
            match self.transport.read(&mut buffer) {
                Ok(0) => {
                    return Err(Error::Io(std::io::Error::from(
                        std::io::ErrorKind::UnexpectedEof,
                    )))
                }
                Ok(count) => {
                    response.extend_from_slice(&buffer[..count]);
                    if response.contains(&b'>') {
                        break;
                    }
                }
                Err(err)
                    if err.kind() == std::io::ErrorKind::WouldBlock
                        || err.kind() == std::io::ErrorKind::TimedOut =>
                {
                    if Instant::now() >= deadline {
                        return Err(Error::Timeout(command.to_string()));
                    }
                }
                Err(err) if err.kind() == std::io::ErrorKind::Interrupted => {}
                Err(err) => return Err(Error::Io(err)),
            }
        }
        let text = String::from_utf8_lossy(&response);
        Ok(text.replace('>', ""))
    }
}

fn extract_data(text: &str, response_mode: u8, pid: u8) -> Option<Vec<u8>> {
    response_lines(text).find_map(|line| {
        let bytes = parse_hex_line(line)?;
        // Headers are off after init, but a clone that ignored `ATH0` still
        // prefixes the payload with a 2-4 byte CAN header.
        let start = bytes
            .windows(2)
            .take(5)
            .position(|pair| pair == [response_mode, pid])?;
        Some(bytes[start + 2..].to_vec())
    })
}

/// Only a single hex digit 0-9 / A-C is a valid ELM327 protocol number.
fn normalize_protocol(protocol: Option<&str>) -> char {
    match protocol.map(str::trim).and_then(|p| p.chars().next()) {
        Some(c)
            if protocol.map(str::trim).map(str::len) == Some(1)
                && matches!(c.to_ascii_uppercase(), '0'..='9' | 'A'..='C') =>
        {
            c.to_ascii_uppercase()
        }
        _ => '0',
    }
}

fn check_adapter_error(text: &str) -> Result<(), Error> {
    let upper = text.to_ascii_uppercase();
    for (marker, code) in [
        ("UNABLE TO CONNECT", ERR_UNABLE_CONNECT),
        ("CAN ERROR", ERR_CAN_ERROR),
        ("BUS ERROR", ERR_BUS_ERROR),
        ("BUS INIT: ERROR", ERR_BUS_ERROR),
        ("STOPPED", ERR_STOPPED),
    ] {
        if upper.contains(marker) {
            return Err(Error::Adapter(code.to_string()));
        }
    }
    if response_lines(&upper).any(|line| line.trim() == "?") {
        return Err(Error::Adapter(ERR_ADAPTER_REJECTED.into()));
    }
    Ok(())
}

fn first_value(text: &str) -> String {
    response_lines(text)
        .find(|line| {
            !line.is_empty() && !matches!(*line, "OK" | "SEARCHING..." | "ATI" | "ATDP" | "ATDPN" | "ATRV")
        })
        .unwrap_or("")
        .to_string()
}

fn parse_voltage(text: &str) -> Option<f64> {
    response_lines(text).find_map(|line| {
        let line = line.trim().trim_end_matches(['V', 'v']).trim();
        line.parse::<f64>().ok()
    })
}

fn protocol_label(raw: &str) -> String {
    if raw.contains("ISO 15765") || raw.contains("ISO 9141") || raw.contains("ISO 14230") {
        return raw.to_string();
    }
    let code = raw.trim().trim_start_matches('A');
    let label = match code {
        "0" => "AUTO",
        "1" => "SAE J1850 PWM",
        "2" => "SAE J1850 VPW",
        "3" => "ISO 9141-2",
        "4" => "ISO 14230-4 KWP (5 baud)",
        "5" => "ISO 14230-4 KWP (fast)",
        "6" => "ISO 15765-4 CAN 11-bit 500 kbps",
        "7" => "ISO 15765-4 CAN 29-bit 500 kbps",
        "8" => "ISO 15765-4 CAN 11-bit 250 kbps",
        "9" => "ISO 15765-4 CAN 29-bit 250 kbps",
        "A" => "SAE J1939",
        "B" => "USER1",
        "C" => "USER2",
        _ => return raw.trim().to_string(),
    };
    label.to_string()
}

/// SAE J1979 PID 1C values. 6-9 and 12-13 include EOBD (Europe), 10-13 JOBD
/// (Japan), 28-32 Brazil / Korea / India variants.
fn obd_standard_label(code: u8) -> Option<&'static str> {
    Some(match code {
        1 => "OBD-II (CARB)",
        2 => "OBD (EPA)",
        3 => "OBD + OBD-II",
        4 => "OBD-I",
        5 => "Non-OBD",
        6 => "EOBD",
        7 => "EOBD + OBD-II",
        8 => "EOBD + OBD",
        9 => "EOBD + OBD + OBD-II",
        10 => "JOBD",
        11 => "JOBD + OBD-II",
        12 => "JOBD + EOBD",
        13 => "JOBD + EOBD + OBD-II",
        17 => "EMD",
        18 => "EMD+",
        19 => "HD OBD-C",
        20 => "HD OBD",
        21 => "WWH-OBD",
        23 => "HD EOBD-I",
        24 => "HD EOBD-I N",
        25 => "HD EOBD-II",
        26 => "HD EOBD-II N",
        28 => "OBDBr-1",
        29 => "OBDBr-2",
        30 => "KOBD",
        31 => "IOBD I",
        32 => "IOBD II",
        33 => "HD EOBD-IV",
        _ => return None,
    })
}

/// SAE J1979 PID 51 values.
fn fuel_type_label(code: u8) -> Option<&'static str> {
    Some(match code {
        1 => "Gasoline",
        2 => "Methanol",
        3 => "Ethanol",
        4 => "Diesel",
        5 => "LPG",
        6 => "CNG",
        7 => "Propane",
        8 => "Electric",
        9 => "Bifuel gasoline",
        10 => "Bifuel methanol",
        11 => "Bifuel ethanol",
        12 => "Bifuel LPG",
        13 => "Bifuel CNG",
        14 => "Bifuel propane",
        15 => "Bifuel electricity",
        16 => "Bifuel electric + combustion",
        17 => "Hybrid gasoline",
        18 => "Hybrid ethanol",
        19 => "Hybrid diesel",
        20 => "Hybrid electric",
        21 => "Hybrid electric + combustion",
        22 => "Hybrid regenerative",
        23 => "Bifuel diesel",
        _ => return None,
    })
}

/// Many hybrids and EVs report PID 5B (hybrid battery life) even when PID 51
/// is missing, so that also marks an electrified vehicle.
fn powertrain(fuel_type: Option<u8>, supported: &[u8]) -> &'static str {
    match fuel_type {
        Some(8) => "ev",
        Some(16..=22) => "hybrid",
        _ if supported.contains(&0x5B) => "hybrid",
        _ => "ice",
    }
}

fn extract_vin(text: &str) -> Option<String> {
    let mut bytes = Vec::new();
    for line in response_lines(text) {
        if let Some(part) = parse_hex_line(line) {
            bytes.extend(part);
        }
    }
    let start = bytes.windows(2).position(|pair| pair == [0x49, 0x02])?;
    let printable: String = bytes[start + 2..]
        .iter()
        .filter(|byte| **byte >= 0x20 && **byte <= 0x7E)
        .map(|byte| *byte as char)
        .filter(|ch| ch.is_ascii_alphanumeric())
        .collect();
    for index in 0..printable.len().saturating_sub(16) {
        let candidate = &printable[index..index + 17];
        if candidate.chars().all(|ch| {
            ch.is_ascii_digit() || (ch.is_ascii_uppercase() && !matches!(ch, 'I' | 'O' | 'Q'))
        }) {
            return Some(candidate.to_string());
        }
    }
    None
}

fn extract_calibration_id(text: &str) -> Option<String> {
    let mut bytes = Vec::new();
    for line in response_lines(text) {
        if let Some(part) = parse_hex_line(line) {
            bytes.extend(part);
        }
    }
    let start = bytes.windows(2).position(|pair| pair == [0x49, 0x04])?;
    let value: String = bytes[start + 2..]
        .iter()
        .filter(|byte| **byte >= 0x20 && **byte <= 0x7E)
        .map(|byte| *byte as char)
        .collect();
    let value = value.trim().to_string();
    if value.len() >= 4 {
        Some(value)
    } else {
        None
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::transport::MockTransport;

    fn mock() -> MockTransport {
        MockTransport::new([
            ("ATZ".into(), "ELM327 v1.5".into()),
            ("ATE0".into(), "OK".into()),
            ("ATL0".into(), "OK".into()),
            ("ATS0".into(), "OK".into()),
            ("ATH0".into(), "OK".into()),
            ("ATSP0".into(), "OK".into()),
            ("0100".into(), "41 00 BE 3F A8 13".into()),
            ("0120".into(), "41 20 80 00 00 00".into()),
            ("ATI".into(), "ELM327 v1.5".into()),
            ("ATDPN".into(), "A6".into()),
            ("ATRV".into(), "12.6V".into()),
            ("0101".into(), "41 01 83 07 65 00".into()),
            (
                "0902".into(),
                "0: 49 02 01 4D 52 30 42 31 52 37\r1: 32 35 32 33 34 35 36 37 38 39".into(),
            ),
            (
                "0904".into(),
                "49 04 01 38 39 36 36 33 2D 30 44 30 31 30".into(),
            ),
            ("010C".into(), "41 0C 1A F8".into()),
            ("03".into(), "43 01 33 01 71 00 00 00".into()),
            ("04".into(), "44".into()),
        ])
    }

    #[test]
    fn initializes_and_reads_identity() {
        let elm = Elm327::init(Box::new(mock()), "demo", "mock").unwrap();
        assert_eq!(elm.elm_version, "ELM327 v1.5");
        assert!(elm.protocol.contains("ISO 15765-4"));
        assert_eq!(elm.voltage, Some(12.6));
        assert_eq!(elm.vin.as_deref(), Some("MR0B1R72523456789"));
        assert_eq!(elm.calibration_id.as_deref(), Some("89663-0D010"));
        assert!(elm.supported.contains(&0x0C));
        assert!(elm.mil);
        assert_eq!(elm.dtc_count, 3);
    }

    #[test]
    fn reads_pid_and_dtcs() {
        let mut elm = Elm327::init(Box::new(mock()), "demo", "mock").unwrap();
        let rpm = elm.read_pid(0x0C).unwrap().unwrap();
        assert!((rpm - 1726.0).abs() < 0.001);
        assert_eq!(
            elm.read_dtcs(0x03).unwrap(),
            vec!["P0133".to_string(), "P0171".to_string()]
        );
        elm.clear_dtcs().unwrap();
        assert!(!elm.mil);
        assert_eq!(elm.dtc_count, 0);
    }

    #[test]
    fn tolerates_headers_left_on() {
        assert_eq!(
            extract_data("7E8 41 0C 1A F8", 0x41, 0x0C),
            Some(vec![0x1A, 0xF8])
        );
        assert_eq!(extract_data("NO DATA", 0x41, 0x0C), None);
    }

    #[test]
    fn keeps_adapter_when_ignition_is_off() {
        let elm = Elm327::init(
            Box::new(MockTransport::new([
                ("ATZ".into(), "ELM327 v1.5".into()),
                ("ATE0".into(), "OK".into()),
                ("ATL0".into(), "OK".into()),
                ("ATS0".into(), "OK".into()),
                ("ATH0".into(), "OK".into()),
                ("ATSP0".into(), "OK".into()),
                ("ATI".into(), "ELM327 v1.5".into()),
                ("ATDPN".into(), "AUTO".into()),
                ("ATRV".into(), "12.4V".into()),
                ("0100".into(), "NO DATA".into()),
            ])),
            "serial",
            "/dev/cu.OBDII",
        )
        .unwrap();

        let info = elm.info();
        assert!(!info.ecu_online);
        assert_eq!(info.elm_version, "ELM327 v1.5");
        assert_eq!(info.voltage, Some(12.4));
        assert!(info.supported.is_empty());
        assert!(info.vin.is_none());
    }

    #[test]
    fn reads_jobd_standard() {
        let mut transport = mock();
        transport.set("011C", "41 1C 0A");
        let elm = Elm327::init(Box::new(transport), "demo", "mock").unwrap();
        assert_eq!(elm.obd_standard.as_deref(), Some("JOBD"));
        assert_eq!(obd_standard_label(13), Some("JOBD + EOBD + OBD-II"));
        assert_eq!(obd_standard_label(6), Some("EOBD"));
        assert_eq!(obd_standard_label(30), Some("KOBD"));
        assert_eq!(obd_standard_label(0), None);
    }

    #[test]
    fn old_firmware_falls_back_to_atdp() {
        let mut transport = mock();
        transport.set("ATDPN", "?");
        transport.set("ATDP", "ISO 9141-2");
        let elm = Elm327::init(Box::new(transport), "serial", "x").unwrap();
        assert_eq!(elm.protocol, "ISO 9141-2");
    }

    #[test]
    fn sweeps_protocols_when_auto_search_fails() {
        // Auto search finds nothing; manual ISO 14230 fast init (ATTP5) works.
        let mut transport = mock();
        transport.set("0100", "UNABLE TO CONNECT");
        transport.set("ATTP5", "OK");
        transport.set_after("ATTP5", "0100", "41 00 BE 3F A8 13");
        let elm = Elm327::init(Box::new(transport), "serial", "x").unwrap();
        assert!(elm.ecu_online);
    }

    #[test]
    fn forced_protocol_is_not_swept() {
        let mut transport = mock();
        transport.set("ATSP4", "OK");
        transport.set("0100", "UNABLE TO CONNECT");
        let elm =
            Elm327::init_with_protocol(Box::new(transport), "serial", "x", Some("4")).unwrap();
        assert!(!elm.ecu_online);
    }

    #[test]
    fn reads_freeze_frame() {
        let mut transport = mock();
        transport.set("020200", "42 02 00 01 33");
        transport.set("020000", "42 00 00 18 18 00 00");
        transport.set("020500", "42 05 00 80");
        transport.set("020C00", "42 0C 00 1A F8");
        let mut elm = Elm327::init(Box::new(transport), "demo", "mock").unwrap();
        let frame = elm.read_freeze_frame().unwrap();
        assert_eq!(frame.dtc.as_deref(), Some("P0133"));
        let pids: Vec<_> = frame.values.iter().map(|v| v.pid.as_str()).collect();
        assert_eq!(pids, ["05", "0C"]);
        assert_eq!(frame.values[0].value, 88.0);
    }

    #[test]
    fn freeze_frame_empty_when_unsupported() {
        let mut elm = Elm327::init(Box::new(mock()), "demo", "mock").unwrap();
        let frame = elm.read_freeze_frame().unwrap();
        assert!(frame.dtc.is_none() && frame.values.is_empty());
    }

    #[test]
    fn detects_hybrid_and_ev() {
        let mut transport = mock();
        transport.set("0151", "41 51 15");
        let elm = Elm327::init(Box::new(transport), "demo", "mock").unwrap();
        let info = elm.info();
        assert_eq!(info.powertrain, "hybrid");
        assert_eq!(info.fuel_type.as_deref(), Some("Hybrid electric + combustion"));

        assert_eq!(powertrain(Some(8), &[]), "ev");
        assert_eq!(powertrain(None, &[0x0C, 0x5B]), "hybrid");
        assert_eq!(powertrain(Some(1), &[0x0C]), "ice");
        assert_eq!(powertrain(None, &[]), "ice");
    }

    #[test]
    fn protocol_number_is_validated() {
        assert_eq!(normalize_protocol(None), '0');
        assert_eq!(normalize_protocol(Some("4")), '4');
        assert_eq!(normalize_protocol(Some("a")), 'A');
        assert_eq!(normalize_protocol(Some("ATZ")), '0');
        assert_eq!(normalize_protocol(Some("")), '0');
        assert_eq!(normalize_protocol(Some("D")), '0');
    }
}
