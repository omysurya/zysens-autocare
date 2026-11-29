//! Diagnostik: `cargo run -p obd-core --example detect`
//!
//! Cetak port serial yang menjawab seperti adapter ELM327 / STN.

fn main() {
    let adapters = obd_core::probe::detect_adapters();
    if adapters.is_empty() {
        println!("tidak ada adapter yang menjawab");
        return;
    }
    for adapter in adapters {
        println!(
            "{} @ {} baud -> {}",
            adapter.path, adapter.baud, adapter.version
        );
    }
}
