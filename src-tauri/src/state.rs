use std::sync::{Arc, Mutex};

use obd_core::Elm327;

#[derive(Clone, Default)]
pub struct AppState {
    pub connection: Arc<Mutex<Option<Elm327>>>,
    pub lang: Arc<Mutex<String>>,
}

impl AppState {
    pub fn lang(&self) -> String {
        self.lang
            .lock()
            .map(|guard| guard.clone())
            .unwrap_or_else(|_| "id".to_string())
    }

    pub fn set_lang(&self, lang: &str) {
        if let Ok(mut guard) = self.lang.lock() {
            *guard = if lang == "en" { "en" } else { "id" }.to_string();
        }
    }
}
