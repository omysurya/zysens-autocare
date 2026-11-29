//! Find which serial ports answer like an ELM327 / STN adapter.
//!
//! Used by the "Deteksi otomatis" button so the user does not have to guess
//! between a CH340 cable, a CP2102 cable, or a paired Bluetooth adapter.

#[cfg(not(any(target_os = "android", target_os = "ios")))]
use std::io::Write;
#[cfg(not(any(target_os = "android", target_os = "ios")))]
use std::time::{Duration, Instant};

use serde::Serialize;

use crate::hex::response_lines;
use crate::transport::list_serial_ports;

pub const COMMON_BAUDS: [u32; 4] = [38_400, 9_600, 115_200, 57_600];

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct DetectedAdapter {
    pub path: String,
    pub baud: u32,
    pub version: String,
}

/// Ask one port for its banner. `None` when nothing OBD-like answers.
#[cfg(not(any(target_os = "android", target_os = "ios")))]
pub fn probe_port(path: &str, baud: u32) -> Option<String> {
    let mut port = serialport::new(path, baud)
        .timeout(Duration::from_millis(100))
        .open()
        .ok()?;

    if port.write_all(b"ATI\r").is_ok() {
        if let Some(version) = banner(&read_until_prompt(&mut *port, Duration::from_millis(900))) {
            return Some(version);
        }
    }

    // Some clones stay quiet until they see a reset.
    if port.write_all(b"ATZ\r").is_err() {
        return None;
    }
    let _ = read_until_prompt(&mut *port, Duration::from_millis(1600));
    port.write_all(b"ATI\r").ok()?;
    banner(&read_until_prompt(&mut *port, Duration::from_millis(1200)))
}

#[cfg(any(target_os = "android", target_os = "ios"))]
pub fn probe_port(_path: &str, _baud: u32) -> Option<String> {
    None
}

/// Probe every plausible port at 38400 first, then the other common bauds for
/// ports whose name looks like a serial adapter.
#[cfg(not(any(target_os = "android", target_os = "ios")))]
pub fn detect_adapters() -> Vec<DetectedAdapter> {
    let mut found = Vec::new();
    for port in list_serial_ports() {
        let path = port.path;
        if is_noise(&path) {
            continue;
        }
        if let Some(version) = probe_port(&path, 38_400) {
            found.push(DetectedAdapter {
                path,
                baud: 38_400,
                version,
            });
            continue;
        }
        if looks_like_adapter(&path) {
            for baud in [9_600, 115_200, 57_600] {
                if let Some(version) = probe_port(&path, baud) {
                    found.push(DetectedAdapter {
                        path,
                        baud,
                        version,
                    });
                    break;
                }
            }
        }
    }
    found
}

#[cfg(any(target_os = "android", target_os = "ios"))]
pub fn detect_adapters() -> Vec<DetectedAdapter> {
    Vec::new()
}

#[cfg(not(any(target_os = "android", target_os = "ios")))]
fn read_until_prompt(port: &mut dyn serialport::SerialPort, timeout: Duration) -> String {
    let deadline = Instant::now() + timeout;
    let mut response = Vec::new();
    let mut buffer = [0u8; 256];
    while Instant::now() < deadline {
        match port.read(&mut buffer) {
            Ok(0) => break,
            Ok(count) => {
                response.extend_from_slice(&buffer[..count]);
                if response.contains(&b'>') {
                    break;
                }
            }
            Err(err)
                if err.kind() == std::io::ErrorKind::TimedOut
                    || err.kind() == std::io::ErrorKind::WouldBlock => {}
            Err(_) => break,
        }
    }
    String::from_utf8_lossy(&response).into_owned()
}

fn banner(text: &str) -> Option<String> {
    response_lines(text)
        .filter(|line| !line.eq_ignore_ascii_case("ATI") && !line.eq_ignore_ascii_case("ATZ"))
        .find(|line| {
            let upper = line.to_ascii_uppercase();
            ["ELM", "STN", "OBD", "VAG", "INTERPRETER"]
                .iter()
                .any(|marker| upper.contains(marker))
        })
        .map(|line| line.trim().to_string())
}

fn is_noise(path: &str) -> bool {
    let lower = path.to_ascii_lowercase();
    lower.contains("debug-console")
        || lower.contains("incoming-port")
        || lower.contains("bluetooth-modem")
        || (lower.starts_with("/dev/tty.") && cfg!(target_os = "macos"))
}

fn looks_like_adapter(path: &str) -> bool {
    let lower = path.to_ascii_lowercase();
    [
        "obd", "elm", "vgate", "obdlink", "stn", "usb", "serial", "acm", "wch",
    ]
    .iter()
    .any(|marker| lower.contains(marker))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn reads_known_banners() {
        assert_eq!(banner("ATI\rELM327 v1.5\r\r>"), Some("ELM327 v1.5".into()));
        assert_eq!(banner("STN1110 v4.0.1\r\r>"), Some("STN1110 v4.0.1".into()));
        assert_eq!(
            banner("OBDII to RS232 Interpreter\r\r>"),
            Some("OBDII to RS232 Interpreter".into())
        );
        assert_eq!(banner("OK\r\r>"), None);
        assert_eq!(banner("NO DATA\r\r>"), None);
    }

    #[test]
    fn filters_noise_ports() {
        assert!(is_noise("/dev/cu.debug-console"));
        assert!(is_noise("/dev/cu.Bluetooth-Incoming-Port"));
        assert!(!is_noise("/dev/cu.OBDII"));
    }
}
