//! Diagnostik adapter dari terminal:
//! `cargo run -p obd-core --example probe -- /dev/cu.OBDII [baud]`
//!
//! Hanya membaca. Tidak pernah menghapus DTC.

use std::time::Duration;

use obd_core::transport::SerialTransport;
use obd_core::Elm327;

fn main() {
    let mut args = std::env::args().skip(1);
    let Some(port) = args.next() else {
        eprintln!("pakai: probe <port> [baud]");
        std::process::exit(2);
    };
    let baud = args
        .next()
        .and_then(|value| value.parse().ok())
        .unwrap_or(38_400);

    println!("membuka {port} @ {baud}…");
    let transport = match SerialTransport::open(&port, baud) {
        Ok(transport) => transport,
        Err(err) => {
            eprintln!("gagal membuka port: {err}");
            std::process::exit(1);
        }
    };

    let mut elm = match Elm327::init(Box::new(transport), "serial", port.clone()) {
        Ok(elm) => elm,
        Err(err) => {
            eprintln!("init gagal: {err}");
            std::process::exit(1);
        }
    };

    println!("{:#?}", elm.info());

    for pid in [0x0C, 0x0D, 0x05, 0x42] {
        match elm.read_pid(pid) {
            Ok(Some(value)) => println!("PID {pid:02X} = {value:.2}"),
            Ok(None) => println!("PID {pid:02X} = tidak didukung"),
            Err(err) => println!("PID {pid:02X} = error: {err}"),
        }
        std::thread::sleep(Duration::from_millis(100));
    }

    match elm.read_dtcs(0x03) {
        Ok(codes) if codes.is_empty() => println!("DTC tersimpan: tidak ada"),
        Ok(codes) => println!("DTC tersimpan: {}", codes.join(", ")),
        Err(err) => println!("baca DTC gagal: {err}"),
    }
}
