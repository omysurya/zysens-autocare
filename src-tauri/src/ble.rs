use std::collections::VecDeque;
use std::io;
use std::sync::mpsc::{self, Receiver, RecvTimeoutError, Sender};
use std::thread;
use std::time::Duration;

use obd_core::transport::Transport;
use tauri_plugin_blec::models::{CharProps, Service, WriteType};
use tauri_plugin_blec::OnDisconnectHandler;
use tokio::sync::mpsc as tokio_mpsc;
use uuid::Uuid;

use crate::i18n::tr;

enum Command {
    Write {
        data: Vec<u8>,
        reply: Sender<Result<(), String>>,
    },
    Stop,
}

struct Choice {
    service: Uuid,
    write: Uuid,
    notify: Uuid,
    write_type: WriteType,
}

/// BLE transport for ELM327 adapters that expose a serial-over-BLE
/// characteristic (FFE0/FFE1 or FFF0/FFF1+FFF2 on most clones).
pub struct BleTransport {
    commands: tokio_mpsc::Sender<Command>,
    notifications: Receiver<Vec<u8>>,
    pending: VecDeque<u8>,
    timeout: Duration,
    lang: String,
}

impl BleTransport {
    pub fn connect(address: &str, lang: &str) -> Result<Self, String> {
        let (commands, command_rx) = tokio_mpsc::channel(8);
        let (notify_tx, notifications) = mpsc::channel();
        let (ready_tx, ready_rx) = mpsc::channel();
        let address = address.to_string();
        let lang = lang.to_string();
        let worker_lang = lang.clone();

        thread::spawn(move || {
            let runtime = match tokio::runtime::Builder::new_multi_thread()
                .worker_threads(2)
                .enable_all()
                .build()
            {
                Ok(runtime) => runtime,
                Err(err) => {
                    let _ = ready_tx.send(Err(tr(
                        &worker_lang,
                        "ble_runtime",
                        &[("detail", err.to_string())],
                    )));
                    return;
                }
            };

            runtime.block_on(async move {
                let connection = match open_connection(&address, notify_tx, &worker_lang).await {
                    Ok(connection) => connection,
                    Err(err) => {
                        let _ = ready_tx.send(Err(err));
                        return;
                    }
                };
                let (connection, choice) = connection;
                let _ = ready_tx.send(Ok(()));

                let mut command_rx = command_rx;
                while let Some(command) = command_rx.recv().await {
                    match command {
                        Command::Write { data, reply } => {
                            let mut result = connection
                                .send_data(
                                    choice.write,
                                    Some(choice.service),
                                    &data,
                                    choice.write_type,
                                )
                                .await
                                .map_err(|err| err.to_string());
                            if result.is_err()
                                && matches!(choice.write_type, WriteType::WithoutResponse)
                            {
                                result = connection
                                    .send_data(
                                        choice.write,
                                        Some(choice.service),
                                        &data,
                                        WriteType::WithResponse,
                                    )
                                    .await
                                    .map_err(|err| err.to_string());
                            }
                            let _ = reply.send(result);
                        }
                        Command::Stop => {
                            let _ = connection.disconnect().await;
                            break;
                        }
                    }
                }
            });
        });

        match ready_rx.recv_timeout(Duration::from_secs(35)) {
            Ok(Ok(())) => Ok(Self {
                commands,
                notifications,
                pending: VecDeque::new(),
                timeout: Duration::from_millis(50),
                lang,
            }),
            Ok(Err(err)) => Err(err),
            Err(_) => Err(tr(&lang, "ble_connect_timeout", &[])),
        }
    }
}

async fn open_connection(
    address: &str,
    notify_tx: Sender<Vec<u8>>,
    lang: &str,
) -> Result<(tauri_plugin_blec::Connection, Choice), String> {
    let generic =
        |error: tauri_plugin_blec::Error| tr(lang, "ble_generic", &[("detail", error.to_string())]);
    let allowed = tauri_plugin_blec::check_permissions(true)
        .await
        .map_err(|error| generic(error))?;
    if !allowed {
        return Err(tr(lang, "ble_permission_denied", &[]));
    }

    let handler = tauri_plugin_blec::get_handler().map_err(|error| generic(error))?;
    let connection = handler
        .connect(address, OnDisconnectHandler::None, false)
        .await
        .map_err(|error| generic(error))?;
    let services = connection
        .services()
        .await
        .map_err(|error| generic(error))?;
    let choice = pick_characteristics(&services).ok_or_else(|| tr(lang, "ble_no_chars", &[]))?;

    connection
        .subscribe(choice.notify, Some(choice.service), move |data: Vec<u8>| {
            let _ = notify_tx.send(data);
        })
        .await
        .map_err(|error| generic(error))?;

    Ok((connection, choice))
}

fn pick_characteristics(services: &[Service]) -> Option<Choice> {
    let has_notify = |characteristic: &tauri_plugin_blec::models::Characteristic| {
        characteristic.properties.contains(CharProps::Notify)
            || characteristic.properties.contains(CharProps::Indicate)
    };
    let has_write = |characteristic: &tauri_plugin_blec::models::Characteristic| {
        characteristic.properties.contains(CharProps::Write)
            || characteristic
                .properties
                .contains(CharProps::WriteWithoutResponse)
    };
    let write_type = |characteristic: &tauri_plugin_blec::models::Characteristic| {
        if characteristic
            .properties
            .contains(CharProps::WriteWithoutResponse)
        {
            WriteType::WithoutResponse
        } else {
            WriteType::WithResponse
        }
    };

    // FFE0 / FFE1: most ELM327 BLE clones.
    for service in services {
        if is_short_uuid(service.uuid, 0xFFE0) {
            if let Some(characteristic) = service.characteristics.iter().find(|characteristic| {
                is_short_uuid(characteristic.uuid, 0xFFE1)
                    && has_notify(characteristic)
                    && has_write(characteristic)
            }) {
                return Some(Choice {
                    service: service.uuid,
                    write: characteristic.uuid,
                    notify: characteristic.uuid,
                    write_type: write_type(characteristic),
                });
            }
        }
    }

    // Nordic UART (NUS): used by some BLE OBD adapters and nRF/ESP32 bridges.
    const NUS_SERVICE: u128 = 0x6E40_0001_B5A3_F393_E0A9_E50E_24DC_CA9E;
    const NUS_RX: u128 = 0x6E40_0002_B5A3_F393_E0A9_E50E_24DC_CA9E;
    const NUS_TX: u128 = 0x6E40_0003_B5A3_F393_E0A9_E50E_24DC_CA9E;
    for service in services {
        if service.uuid.as_u128() == NUS_SERVICE {
            let write = service.characteristics.iter().find(|characteristic| {
                characteristic.uuid.as_u128() == NUS_RX && has_write(characteristic)
            });
            let notify = service.characteristics.iter().find(|characteristic| {
                characteristic.uuid.as_u128() == NUS_TX && has_notify(characteristic)
            });
            if let (Some(write), Some(notify)) = (write, notify) {
                return Some(Choice {
                    service: service.uuid,
                    write: write.uuid,
                    notify: notify.uuid,
                    write_type: write_type(write),
                });
            }
        }
    }

    // FFF0 / FFF1 notify + FFF2 write.
    for service in services {
        if is_short_uuid(service.uuid, 0xFFF0) {
            let notify = service.characteristics.iter().find(|characteristic| {
                is_short_uuid(characteristic.uuid, 0xFFF1) && has_notify(characteristic)
            });
            let write = service.characteristics.iter().find(|characteristic| {
                is_short_uuid(characteristic.uuid, 0xFFF2) && has_write(characteristic)
            });
            if let (Some(notify), Some(write)) = (notify, write) {
                return Some(Choice {
                    service: service.uuid,
                    write: write.uuid,
                    notify: notify.uuid,
                    write_type: write_type(write),
                });
            }
        }
    }

    // Any characteristic that can both notify and write.
    for service in services {
        for characteristic in &service.characteristics {
            if has_notify(characteristic) && has_write(characteristic) {
                return Some(Choice {
                    service: service.uuid,
                    write: characteristic.uuid,
                    notify: characteristic.uuid,
                    write_type: write_type(characteristic),
                });
            }
        }
    }

    // Separate notify and write characteristics in the same service.
    for service in services {
        let notify = service.characteristics.iter().find(|c| has_notify(c));
        let write = service.characteristics.iter().find(|c| has_write(c));
        if let (Some(notify), Some(write)) = (notify, write) {
            return Some(Choice {
                service: service.uuid,
                write: write.uuid,
                notify: notify.uuid,
                write_type: write_type(write),
            });
        }
    }

    None
}

fn is_short_uuid(uuid: Uuid, short: u16) -> bool {
    const BASE: u128 = 0x0000_0000_0000_1000_8000_0080_5F9B_34FB;
    uuid.as_u128() == BASE | ((short as u128) << 96)
}

impl Transport for BleTransport {
    fn write_all(&mut self, data: &[u8]) -> io::Result<()> {
        let (reply_tx, reply_rx) = mpsc::channel();
        self.commands
            .blocking_send(Command::Write {
                data: data.to_vec(),
                reply: reply_tx,
            })
            .map_err(|_| {
                io::Error::new(
                    io::ErrorKind::BrokenPipe,
                    tr(&self.lang, "ble_worker_stopped", &[]),
                )
            })?;
        match reply_rx.recv_timeout(Duration::from_secs(5)) {
            Ok(Ok(())) => Ok(()),
            Ok(Err(err)) => Err(io::Error::new(io::ErrorKind::Other, err)),
            Err(_) => Err(io::Error::new(
                io::ErrorKind::TimedOut,
                tr(&self.lang, "ble_timeout", &[]),
            )),
        }
    }

    fn read(&mut self, buf: &mut [u8]) -> io::Result<usize> {
        if self.pending.is_empty() {
            match self.notifications.recv_timeout(self.timeout) {
                Ok(data) => self.pending.extend(data),
                Err(RecvTimeoutError::Timeout) => {
                    return Err(io::Error::from(io::ErrorKind::WouldBlock))
                }
                Err(RecvTimeoutError::Disconnected) => {
                    return Err(io::Error::new(
                        io::ErrorKind::BrokenPipe,
                        tr(&self.lang, "ble_disconnected", &[]),
                    ))
                }
            }
        }
        let count = buf.len().min(self.pending.len());
        for slot in buf.iter_mut().take(count) {
            *slot = self.pending.pop_front().unwrap();
        }
        Ok(count)
    }

    fn set_read_timeout(&mut self, timeout: Duration) -> io::Result<()> {
        self.timeout = timeout.max(Duration::from_millis(10));
        Ok(())
    }
}

impl Drop for BleTransport {
    fn drop(&mut self) {
        let _ = self.commands.try_send(Command::Stop);
    }
}
