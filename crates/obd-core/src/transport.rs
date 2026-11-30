use std::io::{self, Read, Write};
use std::net::{TcpStream, ToSocketAddrs};
use std::time::Duration;

/// Byte stream to an ELM327 adapter. Reads must be short and return
/// `WouldBlock` / `TimedOut` when no byte arrived yet, so the ELM client can
/// enforce its own per-command deadline.
pub trait Transport: Send {
    fn write_all(&mut self, data: &[u8]) -> io::Result<()>;
    fn read(&mut self, buf: &mut [u8]) -> io::Result<usize>;
    fn set_read_timeout(&mut self, timeout: Duration) -> io::Result<()>;
}

const READ_POLL: Duration = Duration::from_millis(50);

pub struct TcpTransport {
    stream: TcpStream,
}

impl TcpTransport {
    pub fn connect(host: &str, port: u16, timeout: Duration) -> io::Result<Self> {
        let addrs = (host, port).to_socket_addrs()?;
        let mut last_error = io::Error::new(io::ErrorKind::NotFound, "host tidak ditemukan");
        for addr in addrs {
            match TcpStream::connect_timeout(&addr, timeout) {
                Ok(stream) => {
                    stream.set_nodelay(true)?;
                    stream.set_read_timeout(Some(READ_POLL))?;
                    stream.set_write_timeout(Some(Duration::from_secs(2)))?;
                    return Ok(Self { stream });
                }
                Err(err) => last_error = err,
            }
        }
        Err(last_error)
    }
}

impl Transport for TcpTransport {
    fn write_all(&mut self, data: &[u8]) -> io::Result<()> {
        self.stream.write_all(data)
    }

    fn read(&mut self, buf: &mut [u8]) -> io::Result<usize> {
        self.stream.read(buf)
    }

    fn set_read_timeout(&mut self, timeout: Duration) -> io::Result<()> {
        self.stream.set_read_timeout(Some(timeout))
    }
}

#[cfg(not(any(target_os = "android", target_os = "ios")))]
pub struct SerialTransport {
    port: Box<dyn serialport::SerialPort>,
}

#[cfg(not(any(target_os = "android", target_os = "ios")))]
impl SerialTransport {
    pub fn open(path: &str, baud: u32) -> serialport::Result<Self> {
        let port = serialport::new(path, baud).timeout(READ_POLL).open()?;
        Ok(Self { port })
    }
}

#[cfg(not(any(target_os = "android", target_os = "ios")))]
impl Transport for SerialTransport {
    fn write_all(&mut self, data: &[u8]) -> io::Result<()> {
        self.port.write_all(data)
    }

    fn read(&mut self, buf: &mut [u8]) -> io::Result<usize> {
        self.port.read(buf)
    }

    fn set_read_timeout(&mut self, timeout: Duration) -> io::Result<()> {
        self.port
            .set_timeout(timeout)
            .map_err(|err| io::Error::new(io::ErrorKind::Other, err))
    }
}

#[derive(Debug, Clone, serde::Serialize)]
#[serde(rename_all = "camelCase")]
pub struct SerialPortEntry {
    pub path: String,
    pub kind: String,
    pub label: String,
    pub vid: Option<u16>,
    pub pid: Option<u16>,
}

#[cfg(not(any(target_os = "android", target_os = "ios")))]
pub fn list_serial_ports() -> Vec<SerialPortEntry> {
    serialport::available_ports()
        .unwrap_or_default()
        .into_iter()
        .map(|port| {
            let (kind, label, vid, pid) = match port.port_type {
                serialport::SerialPortType::UsbPort(info) => {
                    let label = info
                        .product
                        .filter(|value| !value.trim().is_empty())
                        .or_else(|| chip_name(info.vid, info.pid).map(str::to_string))
                        .unwrap_or_else(|| "USB serial".to_string());
                    ("USB".to_string(), label, Some(info.vid), Some(info.pid))
                }
                serialport::SerialPortType::BluetoothPort => (
                    "Bluetooth".to_string(),
                    "Bluetooth serial".to_string(),
                    None,
                    None,
                ),
                serialport::SerialPortType::PciPort => {
                    ("PCI".to_string(), "PCI serial".to_string(), None, None)
                }
                serialport::SerialPortType::Unknown => {
                    ("Serial".to_string(), "Serial port".to_string(), None, None)
                }
            };
            SerialPortEntry {
                path: port.port_name,
                kind,
                label,
                vid,
                pid,
            }
        })
        .collect()
}

/// Common USB-serial bridges used by OBD-II cables.
#[cfg(not(any(target_os = "android", target_os = "ios")))]
fn chip_name(vid: u16, pid: u16) -> Option<&'static str> {
    match (vid, pid) {
        (0x1A86, 0x7523) => Some("CH340"),
        (0x1A86, 0x5523) => Some("CH341"),
        (0x1A86, 0x55D4) => Some("CH9102"),
        (0x10C4, 0xEA60) => Some("CP2102"),
        (0x10C4, 0xEA70) => Some("CP2105"),
        (0x0403, 0x6001) => Some("FT232R"),
        (0x0403, 0x6015) => Some("FT231X"),
        (0x067B, 0x2303) => Some("PL2303"),
        (0x2341, _) => Some("Arduino USB"),
        (0x303A, _) => Some("ESP32 USB"),
        (0x0483, _) => Some("STM32 VCP"),
        _ => None,
    }
}

#[cfg(any(target_os = "android", target_os = "ios"))]
pub fn list_serial_ports() -> Vec<SerialPortEntry> {
    Vec::new()
}

#[cfg(test)]
pub struct MockTransport {
    responses: std::collections::HashMap<String, String>,
    pending: std::collections::VecDeque<u8>,
    timeout: Duration,
    /// `trigger command -> (command, response)` applied once the trigger is seen.
    after: std::collections::HashMap<String, (String, String)>,
}

#[cfg(test)]
impl MockTransport {
    pub fn new(responses: impl IntoIterator<Item = (String, String)>) -> Self {
        Self {
            responses: responses.into_iter().collect(),
            pending: Default::default(),
            timeout: READ_POLL,
            after: Default::default(),
        }
    }

    /// Change the answer to `command` after `trigger` has been sent.
    pub fn set_after(&mut self, trigger: &str, command: &str, response: &str) {
        self.after
            .insert(trigger.to_string(), (command.to_string(), response.to_string()));
    }

    pub fn set(&mut self, command: &str, response: &str) {
        self.responses
            .insert(command.to_string(), response.to_string());
    }
}

#[cfg(test)]
impl Transport for MockTransport {
    fn write_all(&mut self, data: &[u8]) -> io::Result<()> {
        let command = String::from_utf8_lossy(data).trim().to_ascii_uppercase();
        if let Some((target, answer)) = self.after.remove(&command) {
            self.responses.insert(target, answer);
        }
        let response = self
            .responses
            .get(&command)
            .cloned()
            .unwrap_or_else(|| "?".to_string());
        self.pending.extend(response.as_bytes());
        self.pending.extend(b"\r\r>");
        Ok(())
    }

    fn read(&mut self, buf: &mut [u8]) -> io::Result<usize> {
        if self.pending.is_empty() {
            std::thread::sleep(Duration::from_millis(1));
            return Err(io::Error::from(io::ErrorKind::WouldBlock));
        }
        let n = buf.len().min(self.pending.len());
        for slot in buf.iter_mut().take(n) {
            *slot = self.pending.pop_front().unwrap();
        }
        Ok(n)
    }

    fn set_read_timeout(&mut self, timeout: Duration) -> io::Result<()> {
        self.timeout = timeout;
        Ok(())
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::net::TcpListener;
    use std::thread;

    #[test]
    fn tcp_transport_round_trip() {
        let listener = TcpListener::bind("127.0.0.1:0").unwrap();
        let port = listener.local_addr().unwrap().port();
        let server = thread::spawn(move || {
            let (mut stream, _) = listener.accept().unwrap();
            let mut command = [0u8; 16];
            let count = stream.read(&mut command).unwrap();
            assert_eq!(&command[..count], b"010C\r");
            stream.write_all(b"41 0C 1A F8\r\r>").unwrap();
        });

        let mut tcp = TcpTransport::connect("127.0.0.1", port, Duration::from_secs(2)).unwrap();
        tcp.set_read_timeout(Duration::from_millis(50)).unwrap();
        tcp.write_all(b"010C\r").unwrap();

        let deadline = std::time::Instant::now() + Duration::from_secs(2);
        let mut response = Vec::new();
        let mut buffer = [0u8; 64];
        while !response.contains(&b'>') && std::time::Instant::now() < deadline {
            match tcp.read(&mut buffer) {
                Ok(0) => panic!("koneksi ditutup"),
                Ok(count) => response.extend_from_slice(&buffer[..count]),
                Err(err)
                    if err.kind() == io::ErrorKind::WouldBlock
                        || err.kind() == io::ErrorKind::TimedOut => {}
                Err(err) => panic!("{err}"),
            }
        }
        assert_eq!(String::from_utf8_lossy(&response), "41 0C 1A F8\r\r>");
        server.join().unwrap();
    }
}
