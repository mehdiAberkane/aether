mod config;
mod ha;
mod tray;

use tauri_plugin_autostart::MacosLauncher;

#[tauri::command]
fn greet(name: &str) -> String {
    format!("Hello, {}! You've been greeted from Rust!", name)
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_opener::init())
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_process::init())
        .plugin(tauri_plugin_updater::Builder::new().build())
        .plugin(tauri_plugin_autostart::init(
            MacosLauncher::LaunchAgent,
            None,
        ))
        .setup(|app| {
            tray::setup_tray(app)?;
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
        ])
        .run(tauri::generate_context!())
        .expect("error while running tauri application");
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
