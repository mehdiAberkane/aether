use crate::config::atomic_write;
use serde::{Deserialize, Serialize};
use std::fs;
use std::path::{Path, PathBuf};
use std::sync::Mutex;
use tauri::{AppHandle, Manager, PhysicalPosition, PhysicalSize, Runtime, WindowEvent};

const WINDOW_STATE_FILE: &str = "window-state.json";
const MAIN_WINDOW_LABEL: &str = "main";
const MIN_VALID_WIDTH: u32 = 400;
const MIN_VALID_HEIGHT: u32 = 300;
const MIN_VISIBLE_OVERLAP_X: i32 = 100;
const MIN_VISIBLE_OVERLAP_Y: i32 = 60;
const MINIMIZED_SENTINEL_COORD: i32 = -30_000;

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct WindowState {
    pub x: i32,
    pub y: i32,
    pub width: u32,
    pub height: u32,
    #[serde(default)]
    pub maximized: bool,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct MonitorRect {
    pub x: i32,
    pub y: i32,
    pub width: u32,
    pub height: u32,
}

#[derive(Default)]
pub struct WindowStateTracker {
    current: Mutex<Option<WindowState>>,
}

impl WindowStateTracker {
    pub fn new(initial: Option<WindowState>) -> Self {
        Self {
            current: Mutex::new(initial),
        }
    }

    pub fn snapshot(&self) -> Option<WindowState> {
        self.current.lock().ok().and_then(|g| g.clone())
    }

    /// Met à jour les coordonnées et la taille normales (hors état maximisé/minimisé),
    /// ou uniquement le drapeau `maximized` lorsque la fenêtre est maximisée.
    pub fn update_bounds(&self, x: i32, y: i32, width: u32, height: u32, maximized: bool) {
        let Ok(mut guard) = self.current.lock() else {
            return;
        };

        if maximized {
            if let Some(existing) = guard.as_mut() {
                existing.maximized = true;
            } else if is_valid_bounds(x, y, width, height) {
                *guard = Some(WindowState {
                    x,
                    y,
                    width,
                    height,
                    maximized: true,
                });
            }
            return;
        }

        if is_valid_bounds(x, y, width, height) {
            *guard = Some(WindowState {
                x,
                y,
                width,
                height,
                maximized: false,
            });
        }
    }
}

pub fn is_valid_bounds(x: i32, y: i32, width: u32, height: u32) -> bool {
    width >= MIN_VALID_WIDTH
        && height >= MIN_VALID_HEIGHT
        && x > MINIMIZED_SENTINEL_COORD
        && y > MINIMIZED_SENTINEL_COORD
}

/// Vérifie que la fenêtre sauvegardée reste suffisamment visible sur au moins un écran connecté
/// (évite une réouverture hors-écran lorsqu'un moniteur secondaire a été débranché).
pub fn is_rect_visible_on_monitors(state: &WindowState, monitors: &[MonitorRect]) -> bool {
    if !is_valid_bounds(state.x, state.y, state.width, state.height) {
        return false;
    }
    if monitors.is_empty() {
        return true;
    }

    let win_left = i64::from(state.x);
    let win_top = i64::from(state.y);
    let win_right = win_left + i64::from(state.width);
    let win_bottom = win_top + i64::from(state.height);

    monitors.iter().any(|mon| {
        let mon_left = i64::from(mon.x);
        let mon_top = i64::from(mon.y);
        let mon_right = mon_left + i64::from(mon.width);
        let mon_bottom = mon_top + i64::from(mon.height);

        let overlap_x = win_right.min(mon_right) - win_left.max(mon_left);
        let overlap_y = win_bottom.min(mon_bottom) - win_top.max(mon_top);

        overlap_x >= i64::from(MIN_VISIBLE_OVERLAP_X)
            && overlap_y >= i64::from(MIN_VISIBLE_OVERLAP_Y)
    })
}

pub fn load_window_state_from_path(path: &Path) -> Option<WindowState> {
    let bytes = fs::read(path).ok()?;
    let state: WindowState = serde_json::from_slice(&bytes).ok()?;
    if !is_valid_bounds(state.x, state.y, state.width, state.height) {
        return None;
    }
    Some(state)
}

pub fn save_window_state_to_path(path: &Path, state: &WindowState) -> Result<(), String> {
    if !is_valid_bounds(state.x, state.y, state.width, state.height) {
        return Err("Dimensions ou position de fenêtre invalides.".to_string());
    }
    let mut json = serde_json::to_string_pretty(state)
        .map_err(|e| format!("Erreur de sérialisation de l'état fenêtre : {e}"))?;
    json.push('\n');
    atomic_write(path, json.as_bytes())
}

fn window_state_file_path<R: Runtime>(app: &AppHandle<R>) -> Option<PathBuf> {
    app.path()
        .app_config_dir()
        .ok()
        .map(|dir| dir.join(WINDOW_STATE_FILE))
}

fn capture_window_into_tracker<R: Runtime>(window: &tauri::Window<R>) {
    if window.label() != MAIN_WINDOW_LABEL {
        return;
    }
    if window.is_minimized().unwrap_or(false) {
        return;
    }
    let maximized = window.is_maximized().unwrap_or(false);
    let Ok(pos) = window.outer_position() else {
        return;
    };
    let Ok(size) = window.inner_size() else {
        return;
    };

    if let Some(tracker) = window.app_handle().try_state::<WindowStateTracker>() {
        tracker.update_bounds(pos.x, pos.y, size.width, size.height, maximized);
    }
}

/// Charge l'état sauvegardé et restaure la taille/position de la fenêtre principale au démarrage.
pub fn setup_window_state(app: &tauri::App) -> tauri::Result<()> {
    let handle = app.handle();
    let loaded = window_state_file_path(handle)
        .as_deref()
        .and_then(load_window_state_from_path);

    app.manage(WindowStateTracker::new(loaded.clone()));

    let Some(saved) = loaded else {
        return Ok(());
    };
    let Some(window) = app.get_webview_window(MAIN_WINDOW_LABEL) else {
        return Ok(());
    };

    let monitors: Vec<MonitorRect> = window
        .available_monitors()
        .unwrap_or_default()
        .into_iter()
        .map(|m| MonitorRect {
            x: m.position().x,
            y: m.position().y,
            width: m.size().width,
            height: m.size().height,
        })
        .collect();

    if is_rect_visible_on_monitors(&saved, &monitors) {
        let _ = window.set_size(PhysicalSize::new(saved.width, saved.height));
        let _ = window.set_position(PhysicalPosition::new(saved.x, saved.y));
    } else {
        // Moniteur débranché : on restaure au moins la taille et on centre sur l'écran principal.
        let _ = window.set_size(PhysicalSize::new(saved.width, saved.height));
        let _ = window.center();
    }

    if saved.maximized {
        let _ = window.maximize();
    }

    Ok(())
}

/// Sauvegarde sur disque le dernier état valide de la fenêtre.
pub fn persist_window_state<R: Runtime>(app: &AppHandle<R>) {
    if let Some(window) = app.get_webview_window(MAIN_WINDOW_LABEL)
        && !window.is_minimized().unwrap_or(false)
    {
        let maximized = window.is_maximized().unwrap_or(false);
        if let (Ok(pos), Ok(size)) = (window.outer_position(), window.inner_size())
            && let Some(tracker) = app.try_state::<WindowStateTracker>()
        {
            tracker.update_bounds(pos.x, pos.y, size.width, size.height, maximized);
        }
    }

    let Some(tracker) = app.try_state::<WindowStateTracker>() else {
        return;
    };
    let Some(state) = tracker.snapshot() else {
        return;
    };
    let Some(path) = window_state_file_path(app) else {
        return;
    };
    let _ = save_window_state_to_path(&path, &state);
}

pub fn handle_window_event<R: Runtime>(window: &tauri::Window<R>, event: &WindowEvent) {
    if window.label() != MAIN_WINDOW_LABEL {
        return;
    }

    match event {
        WindowEvent::Moved(_) | WindowEvent::Resized(_) => {
            capture_window_into_tracker(window);
        }
        WindowEvent::CloseRequested { .. } | WindowEvent::Destroyed => {
            capture_window_into_tracker(window);
            persist_window_state(window.app_handle());
        }
        _ => {}
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::time::{SystemTime, UNIX_EPOCH};

    fn unique_temp_file(name: &str) -> PathBuf {
        let nanos = SystemTime::now()
            .duration_since(UNIX_EPOCH)
            .expect("clock")
            .as_nanos();
        std::env::temp_dir().join(format!("aether-winstate-{name}-{nanos}.json"))
    }

    #[test]
    fn save_and_load_window_state_roundtrip() {
        let path = unique_temp_file("roundtrip");
        let state = WindowState {
            x: 180,
            y: 90,
            width: 1440,
            height: 900,
            maximized: false,
        };
        save_window_state_to_path(&path, &state).expect("save");
        let loaded = load_window_state_from_path(&path).expect("load");
        assert_eq!(loaded, state);
        let _ = fs::remove_file(&path);
    }

    #[test]
    fn invalid_and_minimized_bounds_are_rejected() {
        assert!(!is_valid_bounds(-32000, -32000, 1280, 820));
        assert!(!is_valid_bounds(100, 100, 200, 150));
        assert!(is_valid_bounds(-1200, 50, 1280, 820));
    }

    #[test]
    fn tracker_preserves_normal_bounds_when_maximized() {
        let tracker = WindowStateTracker::new(None);
        tracker.update_bounds(200, 120, 1280, 820, false);
        tracker.update_bounds(0, 0, 1920, 1080, true);

        let snap = tracker.snapshot().expect("snapshot");
        assert_eq!(snap.x, 200);
        assert_eq!(snap.y, 120);
        assert_eq!(snap.width, 1280);
        assert_eq!(snap.height, 820);
        assert!(snap.maximized);
    }

    #[test]
    fn visibility_check_detects_disconnected_monitor() {
        let primary = MonitorRect {
            x: 0,
            y: 0,
            width: 1920,
            height: 1080,
        };
        let on_primary = WindowState {
            x: 100,
            y: 100,
            width: 1280,
            height: 820,
            maximized: false,
        };
        let on_unplugged_right = WindowState {
            x: 2200,
            y: 100,
            width: 1280,
            height: 820,
            maximized: false,
        };
        assert!(is_rect_visible_on_monitors(&on_primary, &[primary]));
        assert!(!is_rect_visible_on_monitors(
            &on_unplugged_right,
            &[primary]
        ));
    }
}
