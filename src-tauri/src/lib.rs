mod config;
mod ha;
mod pc_context;
mod shortcuts;
mod tray;

use tauri::RunEvent;
use tauri_plugin_autostart::MacosLauncher;

#[tauri::command]
fn greet(name: &str) -> String {
    format!("Hello, {}! You've been greeted from Rust!", name)
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    let app = tauri::Builder::default()
        .plugin(tauri_plugin_opener::init())
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_process::init())
        .plugin(tauri_plugin_updater::Builder::new().build())
        .plugin(tauri_plugin_autostart::init(
            MacosLauncher::LaunchAgent,
            None,
        ))
        .plugin(shortcuts::build_plugin())
        .setup(|app| {
            tray::setup_tray(app)?;
            shortcuts::setup_shortcuts(app)?;
            pc_context::setup_pc_context(app)?;
            Ok(())
        })
        .on_window_event(tray::handle_window_event)
        .invoke_handler(tauri::generate_handler![
            greet,
            config::get_portable_config,
            config::save_portable_config,
            config::export_config_dialog,
            config::import_config_dialog,
            ha::get_ha_credentials_status,
            ha::get_ha_ws_credentials,
            ha::save_ha_credentials,
            ha::clear_ha_credentials,
            ha::test_ha_connection,
            ha::call_ha_service,
            ha::get_ha_states,
            tray::get_system_settings,
            tray::set_minimize_to_tray,
            tray::set_autostart_enabled,
            tray::refresh_tray_menu,
            shortcuts::get_shortcut_sync_status,
            shortcuts::sync_global_shortcuts,
            shortcuts::set_shortcut_recording_mode,
            pc_context::get_pc_context_snapshot,
            pc_context::set_pc_context_idle_threshold,
        ])
        .build(tauri::generate_context!())
        .expect("error while building tauri application");

    app.run(|app_handle, event| {
        if let RunEvent::Exit = event {
            shortcuts::unregister_all_shortcuts(app_handle);
            pc_context::stop_pc_context(app_handle);
        }
    });
}

#[cfg(test)]
mod tests {
    use super::greet;

    #[test]
    fn greet_includes_name() {
        assert_eq!(
            greet("Aether"),
            "Hello, Aether! You've been greeted from Rust!"
        );
    }
}
