mod ambilight;
mod appearance;
mod config;
mod ha;
mod palette;
mod pc_context;
mod shortcuts;
mod tray;
mod watchtower;
mod window_state;

use tauri::{Manager, RunEvent};
use tauri_plugin_autostart::MacosLauncher;

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    let app = tauri::Builder::default()
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_process::init())
        .plugin(tauri_plugin_updater::Builder::new().build())
        .plugin(tauri_plugin_autostart::init(
            MacosLauncher::LaunchAgent,
            None,
        ))
        .plugin(shortcuts::build_plugin())
        .setup(|app| {
            app.manage(palette::PaletteSnapshotState::default());
            app.manage(ambilight::AmbilightState::default());
            window_state::setup_window_state(app)?;
            tray::setup_tray(app)?;
            shortcuts::setup_shortcuts(app)?;
            pc_context::setup_pc_context(app)?;
            Ok(())
        })
        .on_window_event(|window, event| {
            window_state::handle_window_event(window, event);
            tray::handle_window_event(window, event);
            palette::handle_window_event(window, event);
        })
        .invoke_handler(tauri::generate_handler![
            config::get_portable_config,
            config::save_portable_config,
            config::has_config_backup,
            config::restore_config_backup,
            config::reset_corrupt_config,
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
            appearance::pick_wallpaper_dialog,
            appearance::get_wallpaper_data_url,
            appearance::clear_wallpaper,
            palette::toggle_command_palette,
            palette::hide_command_palette,
            palette::update_palette_snapshot,
            palette::get_palette_snapshot,
            palette::execute_palette_action,
            palette::open_main_window_from_palette,
            ambilight::get_ambilight_status,
            ambilight::start_ambilight,
            ambilight::stop_ambilight,
            watchtower::probe_mqtt_anonymous,
        ])
        .build(tauri::generate_context!())
        .expect("error while building tauri application");

    app.run(|app_handle, event| {
        if let RunEvent::Exit = event {
            window_state::persist_window_state(app_handle);
            shortcuts::unregister_all_shortcuts(app_handle);
            pc_context::stop_pc_context(app_handle);
            ambilight::stop_ambilight_internal(app_handle);
        }
    });
}
