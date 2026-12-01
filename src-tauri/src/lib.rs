mod ble;
mod commands;
mod export;
mod i18n;
mod state;

use i18n::tr;
use state::AppState;
use tauri::Manager;

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    // The frontend sets the active language through `set_language` as soon as
    // it loads; before that, ZYSENS_LANG (or English) is used for startup logs.
    let startup_lang = std::env::var("ZYSENS_LANG").unwrap_or_else(|_| "en".to_string());
    let mut builder = tauri::Builder::default()
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_opener::init());
    builder = match tauri_plugin_blec::try_init() {
        Ok(plugin) => builder.plugin(plugin),
        Err(err) => {
            eprintln!(
                "{}",
                tr(
                    &startup_lang,
                    "log_ble_unavailable",
                    &[("detail", format!("{err:?}"))]
                )
            );
            builder
        }
    };

    #[cfg(desktop)]
    {
        builder = builder
            .plugin(tauri_plugin_updater::Builder::new().build())
            .plugin(tauri_plugin_process::init());
    }

    builder
        .manage(AppState::default())
        .on_window_event(|window, event| {
            if let tauri::WindowEvent::CloseRequested { .. } = event {
                let state = window.state::<AppState>();
                let mut guard = state.connection.lock().unwrap();
                *guard = None;
            }
        })
        .invoke_handler(tauri::generate_handler![
            commands::set_language,
            commands::connect,
            commands::disconnect,
            commands::connection_info,
            commands::read_pids,
            commands::read_dtcs,
            commands::read_mode06,
            commands::read_freeze_frame,
            commands::clear_dtcs,
            commands::refresh_ecu,
            commands::scan_ble,
            commands::list_serial_ports,
            commands::detect_serial_adapters,
            export::export_report,
        ])
        .run(tauri::generate_context!())
        .expect("error while running tauri application");
}
