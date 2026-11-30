use std::collections::VecDeque;
use std::io;
use std::time::{Duration, Instant};

use crate::hex::to_hex;
use crate::transport::Transport;

const DEMO_VIN: &str = "MR0B1R72523456789";
const DEMO_CALIBRATION: &str = "89663-0D010";
const DEMO_MOTO_VIN: &str = "MH1JM2310PK123456";
const DEMO_MOTO_CALIBRATION: &str = "DEMO-MOTO-ECU";

const DEMO_PIDS: &[u8] = &[
    0x01, 0x04, 0x05, 0x06, 0x07, 0x0A, 0x0B, 0x0C, 0x0D, 0x0E, 0x0F, 0x10, 0x11, 0x14, 0x1F, 0x20,
    0x21, 0x2F, 0x30, 0x31, 0x32, 0x33, 0x3C, 0x3D, 0x3E, 0x3F, 0x40, 0x42, 0x43, 0x44, 0x45, 0x46,
    0x47, 0x49, 0x4A, 0x4C, 0x51, 0x52, 0x5C, 0x5E, 0x61, 0x62, 0x63, 0x64, 0xA6,
];

/// Motorcycles report far fewer PIDs than cars.
const DEMO_MOTO_PIDS: &[u8] = &[
    0x01, 0x04, 0x05, 0x0B, 0x0C, 0x0D, 0x0E, 0x0F, 0x11, 0x1F, 0x20, 0x2F, 0x33, 0x40, 0x42, 0x46,
];

/// Offline adapter used by the "Demo" button. It answers like a generic
/// ELM327 with a running ECU, so the whole UI can be exercised without a car.
pub struct DemoTransport {
    start: Instant,
    pending: VecDeque<u8>,
    dtc_cleared: bool,
    motor: bool,
}

impl DemoTransport {
    pub fn new() -> Self {
        Self::with_vehicle(false)
    }

    /// Simulated ECU of a motorcycle (`true`) or a car (`false`).
    pub fn with_vehicle(motor: bool) -> Self {
        Self {
            start: Instant::now(),
            pending: VecDeque::new(),
            dtc_cleared: false,
            motor,
        }
    }

    fn pids(&self) -> &'static [u8] {
        if self.motor {
            DEMO_MOTO_PIDS
        } else {
            DEMO_PIDS
        }
    }

    fn build_response(&mut self, command: &str) -> String {
        let elapsed = self.start.elapsed().as_secs_f64();
        match command {
            "ATZ" | "ATI" => "ELM327 v1.5".into(),
            "ATE0" | "ATL0" | "ATS0" | "ATH0" | "ATSP0" => "OK".into(),
            "ATDPN" => if self.motor { "A5" } else { "A6" }.into(),
            "ATRV" => format!("{:.1}V", 13.9 + 0.1 * (elapsed * 0.5).sin()),
            "0100" => format!("41 00 {}", to_hex(&bitmap(self.pids(), 0x00))),
            "0120" => format!("41 20 {}", to_hex(&bitmap(self.pids(), 0x20))),
            "0140" => format!("41 40 {}", to_hex(&bitmap(self.pids(), 0x40))),
            "0101" => {
                if self.dtc_cleared {
                    "41 01 00 07 65 00".into()
                } else {
                    "41 01 81 07 65 00".into()
                }
            }
            "0902" => {
                let vin = if self.motor { DEMO_MOTO_VIN } else { DEMO_VIN };
                format!(
                    "0: 49 02 01 {}\r1: {}",
                    to_hex(&vin.as_bytes()[..7]),
                    to_hex(&vin.as_bytes()[7..])
                )
            }
            "0904" => {
                let cal = if self.motor {
                    DEMO_MOTO_CALIBRATION
                } else {
                    DEMO_CALIBRATION
                };
                format!("49 04 01 {}", to_hex(cal.as_bytes()))
            }
            "03" => {
                if self.dtc_cleared {
                    "43 00 00 00 00 00 00".into()
                } else {
                    "43 01 33 00 00 00 00".into()
                }
            }
            "020200" => "42 02 00 01 33".into(),
            "020000" => "42 00 00 18 18 00 00".into(),
            "020400" => "42 04 00 5A".into(),
            "020500" => "42 05 00 80".into(),
            "020C00" => "42 0C 00 1A F8".into(),
            "020D00" => "42 0D 00 28".into(),
            "06" => "46 01 7F 00 00\r46 03 12 34 00".into(),
            "07" => "47 00 00 00 00 00 00".into(),
            "0A" => "4A 00 00 00 00 00 00".into(),
            "04" => {
                self.dtc_cleared = true;
                "44".into()
            }
            _ => {
                if command.len() == 4 && command.starts_with("01") {
                    if let Ok(pid) = u8::from_str_radix(&command[2..], 16) {
                        if let Some(data) = self.pid_data(pid, elapsed) {
                            return format!("41 {pid:02X} {}", to_hex(&data));
                        }
                    }
                }
                "NO DATA".into()
            }
        }
    }

    fn pid_data(&self, pid: u8, elapsed: f64) -> Option<Vec<u8>> {
        // (idle rpm, rpm span, top speed km/h)
        let (idle, span, top_speed) = if self.motor {
            (1300.0, 7700.0, 110.0)
        } else {
            (800.0, 700.0, 45.0)
        };
        let rpm = idle + span * (0.5 + 0.5 * (elapsed * 0.9).sin());
        let n = (rpm - idle) / span;
        let load = 20.0 + 30.0 * n;
        let throttle = 12.0 + 15.0 * n;
        let maf = 2.2 + rpm / 1000.0 * 2.0;
        let map = 32.0 + 25.0 * n;
        let timing = 12.0 + 10.0 * (elapsed * 0.6).sin();
        let stft = 2.5 * (elapsed * 0.4).sin();
        let ltft = 1.5 * (elapsed * 0.1).sin();
        let o2 = 0.45 + 0.35 * (elapsed * 2.0).sin();
        let data = match pid {
            0x04 => vec![pct(load)],
            0x05 => vec![temp(88.0 + 2.0 * (elapsed * 0.05).sin())],
            0x06 => vec![trim(stft)],
            0x07 => vec![trim(ltft)],
            0x0A => vec![pct(42.0)],
            0x0B => vec![map.round() as u8],
            0x0C => be16(rpm * 4.0).to_vec(),
            0x0D => vec![(n * top_speed).round() as u8],
            0x0E => vec![((timing + 64.0) * 2.0).round() as u8],
            0x0F => vec![temp(34.0 + 3.0 * (elapsed * 0.05).sin())],
            0x10 => be16(maf * 100.0).to_vec(),
            0x11 => vec![pct(throttle)],
            0x14 => vec![(o2 * 200.0).round() as u8, trim(stft)],
            0x1F => be16(elapsed).to_vec(),
            0x21 => be16(0.0).to_vec(),
            0x2F => vec![pct(62.0)],
            0x31 => be16(1200.0 + elapsed * 0.01).to_vec(),
            0x33 => vec![101],
            0x3C => be16((420.0 + 80.0 * n + 40.0) * 10.0).to_vec(),
            0x3D => be16((300.0 + 40.0 + 40.0) * 10.0).to_vec(),
            0x3E => be16((300.0 + 40.0 + 40.0) * 10.0).to_vec(),
            0x3F => be16((300.0 + 40.0 + 40.0) * 10.0).to_vec(),
            0x42 => be16((13.9 + 0.1 * (elapsed * 0.5).sin()) * 1000.0).to_vec(),
            0x43 => be16(load * 255.0 / 100.0).to_vec(),
            0x44 => be16(32768.0).to_vec(), // 1.000 commanded lambda
            0x45 => vec![pct(throttle)],
            0x46 => vec![temp(31.0)],
            0x47 => vec![pct(throttle)],
            0x49 => vec![pct(throttle * 0.9)],
            0x4A => vec![pct(throttle * 0.9)],
            0x4C => vec![pct(throttle)],
            0x51 => be16(0.0).to_vec(),
            0x52 => be16(10130.0).to_vec(),
            0x5C => vec![temp(92.0)],
            0x5E => be16(maf * 0.3 * 20.0).to_vec(),
            0x61 => vec![((load * 2.5 - 125.0) as i8) as u8],
            0x62 => vec![((load * 2.4 - 125.0) as i8) as u8],
            0x63 => be16(250.0).to_vec(),
            0x64 => vec![((load - 125.0) as i8) as u8],
            0x30 => vec![12],
            0x32 => be16((8192.0 - 20.0) * 4.0).to_vec(),
            0xA6 => vec![0x00, 0x05, 0x42, 0x10], // ~34.4k km odometer
            _ => return None,
        };
        Some(data)
    }
}

impl Transport for DemoTransport {
    fn write_all(&mut self, data: &[u8]) -> io::Result<()> {
        let command = String::from_utf8_lossy(data).trim().to_ascii_uppercase();
        let response = self.build_response(&command);
        self.pending.extend(response.as_bytes());
        self.pending.extend(b"\r\r>");
        Ok(())
    }

    fn read(&mut self, buf: &mut [u8]) -> io::Result<usize> {
        if self.pending.is_empty() {
            std::thread::sleep(Duration::from_millis(1));
            return Err(io::Error::from(io::ErrorKind::WouldBlock));
        }
        let count = buf.len().min(self.pending.len());
        for slot in buf.iter_mut().take(count) {
            *slot = self.pending.pop_front().unwrap();
        }
        Ok(count)
    }

    fn set_read_timeout(&mut self, _timeout: Duration) -> io::Result<()> {
        Ok(())
    }
}

fn bitmap(pids: &[u8], base: u8) -> [u8; 4] {
    let mut bytes = [0u8; 4];
    for pid in pids {
        if *pid > base && *pid <= base.saturating_add(32) {
            let index = (*pid - base - 1) as usize;
            bytes[index / 8] |= 0x80 >> (index % 8);
        }
    }
    bytes
}

fn be16(value: f64) -> [u8; 2] {
    (value.round().clamp(0.0, 65535.0) as u16).to_be_bytes()
}

fn pct(value: f64) -> u8 {
    (value.clamp(0.0, 100.0) * 255.0 / 100.0).round() as u8
}

fn temp(value: f64) -> u8 {
    (value + 40.0).clamp(0.0, 255.0).round() as u8
}

fn trim(value: f64) -> u8 {
    (value * 128.0 / 100.0 + 128.0).clamp(0.0, 255.0).round() as u8
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::elm::Elm327;

    #[test]
    fn demo_adapter_supports_the_ui() {
        let mut elm = Elm327::init(Box::new(DemoTransport::new()), "demo", "demo").unwrap();
        assert!(elm.info().supported.contains(&"0C".to_string()));
        assert!(elm.info().ecu_online);
        assert_eq!(elm.info().vin.as_deref(), Some(DEMO_VIN));
        assert!(elm.read_pid(0x0C).unwrap().unwrap() > 700.0);
        assert_eq!(elm.read_dtcs(0x03).unwrap(), vec!["P0133".to_string()]);
        elm.clear_dtcs().unwrap();
        assert!(elm.read_dtcs(0x03).unwrap().is_empty());
        assert_eq!(elm.read_mode06().unwrap().len(), 2);
        assert!(elm.read_pid(0x44).unwrap().unwrap() > 0.0);
        assert!(elm.info().supported.contains(&"52".to_string()));
    }

    #[test]
    fn demo_motorcycle_has_own_identity_and_rpm_range() {
        let mut elm =
            Elm327::init(Box::new(DemoTransport::with_vehicle(true)), "demo", "demo").unwrap();
        let info = elm.info();
        assert!(info.ecu_online);
        assert_eq!(info.vin.as_deref(), Some(DEMO_MOTO_VIN));
        assert!(info.supported.contains(&"0C".to_string()));
        assert!(!info.supported.contains(&"52".to_string()));
        assert!(elm.read_pid(0x0C).unwrap().unwrap() >= 1300.0);
        assert!(elm.read_pid(0x0D).unwrap().unwrap() <= 110.0);
    }
}
