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
    pub supported: Vec<String>,
    pub mil: bool,
    pub dtc_count: u8,
    /// False when the adapter answered but the ECU did not (ignition off).
    pub ecu_online: bool,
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
        let select = format!("ATSP{}", normalize_protocol(protocol));
        let mut elm = Self {
            transport,
            mode: mode.into(),
            target: target.into(),
            elm_version: String::new(),
            protocol: String::new(),
            voltage: None,
            vin: None,
            calibration_id: None,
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
        for command in ["ATE0", "ATL0", "ATS0", "ATH0", select.as_str()] {
            let _ = elm.send_timeout(command, Duration::from_secs(3));
        }

        elm.elm_version = elm.query_first("ATI", Duration::from_secs(3));
        elm.voltage = parse_voltage(&elm.query_first("ATRV", Duration::from_secs(3)));

        // Ignition may be off. Keep the adapter connected so the UI can show
        // its identity and offer "try again" once the ECU wakes up.
        let _ = elm.load_ecu();
        elm.protocol = protocol_label(&elm.query_first("ATDPN", Duration::from_secs(3)));

        Ok(elm)
    }

    /// Retry the ECU handshake on an already connected adapter.
    pub fn refresh_ecu(&mut self) -> Result<ConnectionInfo, Error> {
        self.load_ecu()?;
        self.protocol = protocol_label(&self.query_first("ATDPN", Duration::from_secs(3)));
        Ok(self.info())
    }

    fn load_ecu(&mut self) -> Result<(), Error> {
        self.supported.clear();
        self.vin = None;
        self.calibration_id = None;
        self.mil = false;
        self.dtc_count = 0;
        self.ecu_online = false;

        let first = self.send_timeout("0100", Duration::from_secs(25))?;
        let mut bitmap = extract_data(&first, 0x41, 0x00)
            .ok_or_else(|| Error::Adapter(ERR_ECU_NO_RESPONSE.into()))?;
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
            !line.is_empty() && !matches!(*line, "OK" | "SEARCHING..." | "ATI" | "ATDPN" | "ATRV")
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
    fn protocol_number_is_validated() {
        assert_eq!(normalize_protocol(None), '0');
        assert_eq!(normalize_protocol(Some("4")), '4');
        assert_eq!(normalize_protocol(Some("a")), 'A');
        assert_eq!(normalize_protocol(Some("ATZ")), '0');
        assert_eq!(normalize_protocol(Some("")), '0');
        assert_eq!(normalize_protocol(Some("D")), '0');
    }
}
