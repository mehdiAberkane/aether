use crate::config::{load_current_config, set_minimize_to_tray_in_config};
use serde::Serialize;
use std::sync::atomic::{AtomicBool, Ordering};
use tauri::menu::{Menu, MenuItem, PredefinedMenuItem};
use tauri::tray::{MouseButton, MouseButtonState, TrayIconBuilder, TrayIconEvent};
use tauri::{AppHandle, Emitter, Manager, Runtime, WindowEvent};
use tauri_plugin_autostart::ManagerExt;

pub const TRAY_ID: &str = "aether-tray";
pub const TRAY_ACTION_EVENT: &str = "aether:tray-action";
const MENU_TOGGLE_WINDOW: &str = "tray:toggle_window";
const MENU_QUIT: &str = "tray:quit";
const MENU_GROUP_PREFIX: &str = "tray:group:";
const MENU_SCENE_PREFIX: &str = "tray:scene:";
const MAX_QUICK_ITEMS: usize = 8;

pub struct TraySettingsState {
    pub minimize_to_tray: AtomicBool,
}

impl TraySettingsState {
    pub fn new(minimize_to_tray: bool) -> Self {
        Self {
            minimize_to_tray: AtomicBool::new(minimize_to_tray),
        }
    }

    pub fn is_minimize_to_tray(&self) -> bool {
        self.minimize_to_tray.load(Ordering::Relaxed)
    }

    pub fn set_minimize_to_tray(&self, enabled: bool) {
        self.minimize_to_tray.store(enabled, Ordering::Relaxed);
    }
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct SystemSettingsResponse {
    pub minimize_to_tray: bool,
    pub autostart_enabled: bool,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct TrayActionPayload {
    pub action_type: String,
    pub target_id: String,
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub enum ParsedTrayMenuAction {
    ToggleWindow,
    Quit,
    ToggleGroup(String),
    RunScene(String),
}

pub fn parse_tray_menu_id(id: &str) -> Option<ParsedTrayMenuAction> {
    if id == MENU_TOGGLE_WINDOW {
        return Some(ParsedTrayMenuAction::ToggleWindow);
    }
    if id == MENU_QUIT {
        return Some(ParsedTrayMenuAction::Quit);
    }
    if let Some(group_id) = id.strip_prefix(MENU_GROUP_PREFIX)
        && !group_id.is_empty()
    {
        return Some(ParsedTrayMenuAction::ToggleGroup(group_id.to_string()));
    }
    if let Some(scene_id) = id.strip_prefix(MENU_SCENE_PREFIX)
        && !scene_id.is_empty()
    {
        return Some(ParsedTrayMenuAction::RunScene(scene_id.to_string()));
    }
    None
}

pub fn sync_minimize_to_tray_state(app: &AppHandle, enabled: bool) {
    if let Some(state) = app.try_state::<TraySettingsState>() {
        state.set_minimize_to_tray(enabled);
    }
}

pub fn toggle_main_window<R: Runtime>(app: &AppHandle<R>) {
    let Some(window) = app.get_webview_window("main") else {
        return;
    };
    let visible = window.is_visible().unwrap_or(false);
    let minimized = window.is_minimized().unwrap_or(false);

    if visible && !minimized {
        let _ = window.hide();
    } else {
        let _ = window.unminimize();
        let _ = window.show();
        let _ = window.set_focus();
    }
}

pub fn show_main_window<R: Runtime>(app: &AppHandle<R>) {
    if let Some(window) = app.get_webview_window("main") {
        let _ = window.unminimize();
        let _ = window.show();
        let _ = window.set_focus();
    }
}

pub fn build_tray_menu(app: &AppHandle) -> tauri::Result<Menu<tauri::Wry>> {
    let cfg = load_current_config(app);
    let menu = Menu::new(app)?;

    let open_item = MenuItem::with_id(
        app,
        MENU_TOGGLE_WINDOW,
        "Ouvrir / Masquer Aether",
        true,
        None::<&str>,
    )?;
    menu.append(&open_item)?;
    menu.append(&PredefinedMenuItem::separator(app)?)?;

    let mut has_quick_items = false;

    if !cfg.groups.is_empty() {
        has_quick_items = true;
        let header = MenuItem::with_id(app, "tray:header:groups", "Groupes", false, None::<&str>)?;
        menu.append(&header)?;
        for group in cfg.groups.iter().take(MAX_QUICK_ITEMS) {
            let item_id = format!("{MENU_GROUP_PREFIX}{}", group.id);
            let label = format!("Basculer : {}", group.name);
            let item = MenuItem::with_id(app, item_id, label, true, None::<&str>)?;
            menu.append(&item)?;
        }
    }

    if !cfg.scenes.is_empty() {
        if has_quick_items {
            menu.append(&PredefinedMenuItem::separator(app)?)?;
        }
        has_quick_items = true;
        let header = MenuItem::with_id(app, "tray:header:scenes", "Scènes", false, None::<&str>)?;
        menu.append(&header)?;
        for scene in cfg.scenes.iter().take(MAX_QUICK_ITEMS) {
            let item_id = format!("{MENU_SCENE_PREFIX}{}", scene.id);
            let label = format!("Scène : {}", scene.name);
            let item = MenuItem::with_id(app, item_id, label, true, None::<&str>)?;
            menu.append(&item)?;
        }
    }

    if !has_quick_items {
        let hint = MenuItem::with_id(
            app,
            "tray:hint:empty",
            "Aucun groupe ou scène configuré",
            false,
            None::<&str>,
        )?;
        menu.append(&hint)?;
    }

    menu.append(&PredefinedMenuItem::separator(app)?)?;
    let quit_item = MenuItem::with_id(app, MENU_QUIT, "Quitter Aether", true, None::<&str>)?;
    menu.append(&quit_item)?;

    Ok(menu)
}

pub fn rebuild_tray_menu(app: &AppHandle) -> Result<(), String> {
    let Some(tray) = app.tray_by_id(TRAY_ID) else {
        return Ok(());
    };
    let menu = build_tray_menu(app).map_err(|e| format!("Erreur menu tray : {e}"))?;
    tray.set_menu(Some(menu))
        .map_err(|e| format!("Impossible de mettre à jour le menu tray : {e}"))
}

pub fn setup_tray(app: &tauri::App) -> tauri::Result<()> {
    let handle = app.handle();
    let cfg = load_current_config(handle);
    app.manage(TraySettingsState::new(cfg.system.minimize_to_tray));

    let menu = build_tray_menu(handle)?;
    let mut builder = TrayIconBuilder::with_id(TRAY_ID)
        .menu(&menu)
        .tooltip("Aether — Centre de contrôle domotique")
        .show_menu_on_left_click(false)
        .on_menu_event(|app, event| {
            let Some(action) = parse_tray_menu_id(event.id.as_ref()) else {
                return;
            };
            match action {
                ParsedTrayMenuAction::ToggleWindow => toggle_main_window(app),
                ParsedTrayMenuAction::Quit => app.exit(0),
                ParsedTrayMenuAction::ToggleGroup(target_id) => {
                    let _ = app.emit(
                        TRAY_ACTION_EVENT,
                        TrayActionPayload {
                            action_type: "toggle_group".to_string(),
                            target_id,
                        },
                    );
                }
                ParsedTrayMenuAction::RunScene(target_id) => {
                    let _ = app.emit(
                        TRAY_ACTION_EVENT,
                        TrayActionPayload {
                            action_type: "run_scene".to_string(),
                            target_id,
                        },
                    );
                }
            }
        })
        .on_tray_icon_event(|tray, event| {
            if let TrayIconEvent::Click {
                button: MouseButton::Left,
                button_state: MouseButtonState::Up,
                ..
            } = event
            {
                toggle_main_window(tray.app_handle());
            } else if let TrayIconEvent::DoubleClick {
                button: MouseButton::Left,
                ..
            } = event
            {
                show_main_window(tray.app_handle());
            }
        });

    if let Some(icon) = app.default_window_icon().cloned() {
        builder = builder.icon(icon);
    }

    builder.build(app)?;
    Ok(())
}

pub fn handle_window_event<R: Runtime>(window: &tauri::Window<R>, event: &WindowEvent) {
    if window.label() != "main" {
        return;
    }
    if let WindowEvent::CloseRequested { api, .. } = event {
        let should_minimize = window
            .app_handle()
            .try_state::<TraySettingsState>()
            .map(|s| s.is_minimize_to_tray())
            .unwrap_or(false);
        if should_minimize {
            api.prevent_close();
            let _ = window.hide();
        }
    }
}

#[tauri::command]
pub fn get_system_settings(app: AppHandle) -> Result<SystemSettingsResponse, String> {
    let minimize_to_tray = app
        .try_state::<TraySettingsState>()
        .map(|s| s.is_minimize_to_tray())
        .unwrap_or_else(|| load_current_config(&app).system.minimize_to_tray);

    let autostart_enabled = app.autolaunch().is_enabled().unwrap_or(false);

    Ok(SystemSettingsResponse {
        minimize_to_tray,
        autostart_enabled,
    })
}

#[tauri::command]
pub fn set_minimize_to_tray(
    app: AppHandle,
    enabled: bool,
) -> Result<SystemSettingsResponse, String> {
    set_minimize_to_tray_in_config(&app, enabled)?;
    sync_minimize_to_tray_state(&app, enabled);
    get_system_settings(app)
}

#[tauri::command]
pub fn set_autostart_enabled(
    app: AppHandle,
    enabled: bool,
) -> Result<SystemSettingsResponse, String> {
    let manager = app.autolaunch();
    if enabled {
        manager
            .enable()
            .map_err(|e| format!("Impossible d'activer le démarrage automatique : {e}"))?;
    } else {
        manager
            .disable()
            .map_err(|e| format!("Impossible de désactiver le démarrage automatique : {e}"))?;
    }
    get_system_settings(app)
}

#[tauri::command]
pub fn refresh_tray_menu(app: AppHandle) -> Result<(), String> {
    rebuild_tray_menu(&app)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn parse_tray_menu_id_handles_all_supported_actions() {
        assert_eq!(
            parse_tray_menu_id("tray:toggle_window"),
            Some(ParsedTrayMenuAction::ToggleWindow)
        );
        assert_eq!(
            parse_tray_menu_id("tray:quit"),
            Some(ParsedTrayMenuAction::Quit)
        );
        assert_eq!(
            parse_tray_menu_id("tray:group:grp-bureau"),
            Some(ParsedTrayMenuAction::ToggleGroup("grp-bureau".to_string()))
        );
        assert_eq!(
            parse_tray_menu_id("tray:scene:scene-gaming"),
            Some(ParsedTrayMenuAction::RunScene("scene-gaming".to_string()))
        );
        assert_eq!(parse_tray_menu_id("tray:group:"), None);
        assert_eq!(parse_tray_menu_id("tray:scene:"), None);
        assert_eq!(parse_tray_menu_id("tray:header:groups"), None);
        assert_eq!(parse_tray_menu_id("unknown"), None);
    }

    #[test]
    fn tray_settings_state_toggles_cleanly() {
        let state = TraySettingsState::new(true);
        assert!(state.is_minimize_to_tray());
        state.set_minimize_to_tray(false);
        assert!(!state.is_minimize_to_tray());
    }
}
