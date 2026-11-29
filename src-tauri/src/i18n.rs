//! Server-side strings. The frontend tells the backend the active language
//! through the `set_language` command, so errors and logs follow the same
//! choice as the UI.

fn lookup(_lang: &str, key: &str) -> Option<&'static str> {
    let id = match key {
        "ecu_no_response" => "ECU belum merespons. Nyalakan kontak (ignition ON) lalu coba lagi.",
        "ecu_clear_refused" => "ECU menolak perintah hapus DTC.",
        "adapter_rejected" => "Adapter menolak perintah.",
        "unable_to_connect" => "Adapter tidak bisa terhubung ke ECU.",
        "can_error" => "Error bus CAN pada adapter atau ECU.",
        "bus_error" => "Error bus komunikasi kendaraan.",
        "stopped" => "Komunikasi dihentikan adapter.",
        "adapter_io" => "Koneksi adapter error: {detail}",
        "adapter_timeout" => "Adapter tidak menjawab perintah {cmd} (timeout).",
        "not_connected_ecu" => "Belum terhubung ke ECU.",
        "not_connected_adapter" => "Belum terhubung ke adapter.",
        "task_connect" => "Task koneksi gagal: {detail}",
        "task_read_pid" => "Task baca PID gagal: {detail}",
        "task_dtc" => "Task DTC gagal: {detail}",
        "task_ecu" => "Task ECU gagal: {detail}",
        "wifi_failed" => "Wi-Fi {target}: {detail}",
        "serial_failed" => "Serial {target}: {detail}",
        "serial_mobile" => "Serial hanya tersedia di desktop. Di tablet pakai BLE atau Wi-Fi.",
        "ble_worker_stopped" => "Worker BLE berhenti.",
        "ble_disconnected" => "Koneksi BLE terputus.",
        "ble_timeout" => "BLE tidak menjawab.",
        "ble_permission_denied" => "Izin Bluetooth ditolak.",
        "ble_off" => "Bluetooth mati. Nyalakan Bluetooth lalu pindai lagi.",
        "ble_no_chars" => "Adapter BLE tidak punya karakteristik tulis/notify. Pakai adapter BLE OBD-II yang kompatibel.",
        "ble_runtime" => "Runtime BLE gagal: {detail}",
        "ble_connect_timeout" => "Timeout menghubungkan BLE.",
        "export_io" => "Gagal menulis file: {detail}",
        "export_xlsx" => "Gagal membuat XLSX: {detail}",
        "ble_generic" => "BLE error: {detail}",
        "log_ble_unavailable" => "BLE tidak tersedia: {detail}",
        "pid_invalid" => "PID tidak valid: {pid}",
        "target_demo" => "Simulasi ECU",
        _ => return None,
    };
    Some(id)
}

fn lookup_en(key: &str) -> Option<&'static str> {
    let en = match key {
        "ecu_no_response" => "ECU did not respond. Turn the ignition ON and try again.",
        "ecu_clear_refused" => "ECU refused the clear-DTC command.",
        "adapter_rejected" => "Adapter rejected the command.",
        "unable_to_connect" => "Adapter could not connect to the ECU.",
        "can_error" => "CAN bus error on the adapter or ECU.",
        "bus_error" => "Vehicle communication bus error.",
        "stopped" => "Communication stopped by the adapter.",
        "adapter_io" => "Adapter connection error: {detail}",
        "adapter_timeout" => "Adapter did not answer command {cmd} (timeout).",
        "not_connected_ecu" => "Not connected to the ECU.",
        "not_connected_adapter" => "Not connected to an adapter.",
        "task_connect" => "Connection task failed: {detail}",
        "task_read_pid" => "PID read task failed: {detail}",
        "task_dtc" => "DTC task failed: {detail}",
        "task_ecu" => "ECU task failed: {detail}",
        "wifi_failed" => "Wi-Fi {target}: {detail}",
        "serial_failed" => "Serial {target}: {detail}",
        "serial_mobile" => "Serial is desktop-only. On a tablet use BLE or Wi-Fi.",
        "ble_worker_stopped" => "BLE worker stopped.",
        "ble_disconnected" => "BLE connection lost.",
        "ble_timeout" => "BLE did not answer.",
        "ble_permission_denied" => "Bluetooth permission denied.",
        "ble_off" => "Bluetooth is off. Turn it on and scan again.",
        "ble_no_chars" => "BLE adapter has no writable/notify characteristic. Use a compatible BLE OBD-II adapter.",
        "ble_runtime" => "BLE runtime failed: {detail}",
        "ble_connect_timeout" => "Timed out connecting to BLE.",
        "export_io" => "Could not write file: {detail}",
        "export_xlsx" => "Could not create XLSX: {detail}",
        "ble_generic" => "BLE error: {detail}",
        "log_ble_unavailable" => "BLE unavailable: {detail}",
        "pid_invalid" => "Invalid PID: {pid}",
        "target_demo" => "ECU simulation",
        _ => return None,
    };
    Some(en)
}

pub fn tr(lang: &str, key: &str, vars: &[(&str, String)]) -> String {
    let template = if lang == "en" {
        lookup_en(key)
    } else {
        lookup(lang, key)
    }
    .or_else(|| lookup_en(key))
    .unwrap_or(key);

    let mut out = template.to_string();
    for (name, value) in vars {
        out = out.replace(&format!("{{{name}}}"), value);
    }
    out
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn localizes_errors() {
        assert!(tr("id", "ecu_no_response", &[]).contains("kontak"));
        assert!(tr("en", "ecu_no_response", &[]).contains("ignition"));
        assert_eq!(
            tr("id", "adapter_timeout", &[("cmd", "010C".to_string())]),
            "Adapter tidak menjawab perintah 010C (timeout)."
        );
        assert_eq!(
            tr("en", "adapter_timeout", &[("cmd", "010C".to_string())]),
            "Adapter did not answer command 010C (timeout)."
        );
    }
}
