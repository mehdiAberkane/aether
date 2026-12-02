use serde_json::{Value, json};
use std::sync::Mutex;
use tauri::{AppHandle, Emitter, Manager, Runtime, WindowEvent};

pub const PALETTE_WINDOW_LABEL: &str = "palette";
pub const PALETTE_SHORTCUT_ID: &str = "__aether_palette__";
pub const DEFAULT_PALETTE_ACCELERATOR: &str = "Alt+Space";
pub const PALETTE_OPENED_EVENT: &str = "aether:palette-opened";
pub const PALETTE_EXECUTE_EVENT: &str = "aether:palette-execute";
pub const PALETTE_SNAPSHOT_UPDATED_EVENT: &str = "aether:palette-snapshot-updated";

pub struct PaletteSnapshotState {
    latest: Mutex<Value>,
}

impl Default for PaletteSnapshotState {
    fn default() -> Self {
        Self {
            latest: Mutex::new(json!({
                "entities": {},
                "groups": [],
                "scenes": [],
                "haStatus": "disconnected"
            })),
        }
    }
}

impl PaletteSnapshotState {
    pub fn set(&self, value: Value) {
        if let Ok(mut guard) = self.latest.lock() {
            *guard = value;
        }
    }

    pub fn get(&self) -> Value {
        self.latest
            .lock()
            .map(|g| g.clone())
            .unwrap_or_else(|_| json!({}))
    }
}

pub fn toggle_palette_window<R: Runtime>(app: &AppHandle<R>) {
    let Some(window) = app.get_webview_window(PALETTE_WINDOW_LABEL) else {
        return;
    };
    let visible = window.is_visible().unwrap_or(false);
    if visible {
        let _ = window.hide();
    } else {
        let _ = window.center();
        let _ = window.show();
        let _ = window.set_focus();
        let _ = app.emit_to(PALETTE_WINDOW_LABEL, PALETTE_OPENED_EVENT, ());
    }
}

pub fn hide_palette_window_inner<R: Runtime>(app: &AppHandle<R>) {
    if let Some(window) = app.get_webview_window(PALETTE_WINDOW_LABEL) {
        let _ = window.hide();
    }
}

pub fn handle_window_event<R: Runtime>(window: &tauri::Window<R>, event: &WindowEvent) {
    if window.label() != PALETTE_WINDOW_LABEL {
        return;
    }

    match event {
        WindowEvent::Focused(false) => {
            let _ = window.hide();
        }
        WindowEvent::CloseRequested { api, .. } => {
            // Préserve la fenêtre pré-chauffée en mémoire pour un temps d'ouverture < 50 ms.
            api.prevent_close();
            let _ = window.hide();
        }
        _ => {}
    }
}

#[tauri::command]
pub fn toggle_command_palette(app: AppHandle) {
    toggle_palette_window(&app);
}

#[tauri::command]
pub fn hide_command_palette(app: AppHandle) {
    hide_palette_window_inner(&app);
}

#[tauri::command]
pub fn update_palette_snapshot(app: AppHandle, snapshot: Value) {
    if let Some(state) = app.try_state::<PaletteSnapshotState>() {
        state.set(snapshot.clone());
    }
    let _ = app.emit_to(
        PALETTE_WINDOW_LABEL,
        PALETTE_SNAPSHOT_UPDATED_EVENT,
        snapshot,
    );
}

#[tauri::command]
pub fn get_palette_snapshot(app: AppHandle) -> Value {
    app.try_state::<PaletteSnapshotState>()
        .map(|s| s.get())
        .unwrap_or_else(|| json!({}))
}

#[tauri::command]
pub fn execute_palette_action(app: AppHandle, payload: Value) {
    hide_palette_window_inner(&app);
    let _ = app.emit_to("main", PALETTE_EXECUTE_EVENT, payload);
}

#[tauri::command]
pub fn open_main_window_from_palette(app: AppHandle) {
    hide_palette_window_inner(&app);
    crate::tray::show_main_window(&app);
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn palette_snapshot_state_roundtrips_json() {
        let state = PaletteSnapshotState::default();
        assert_eq!(state.get()["haStatus"], "disconnected");

        let updated = json!({
            "haStatus": "connected",
            "groups": [{"id": "g1", "name": "Bureau"}]
        });
        state.set(updated.clone());
        assert_eq!(state.get(), updated);
    }
}
