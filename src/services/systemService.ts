import { invoke } from "@tauri-apps/api/core";

export interface SystemSettings {
  minimizeToTray: boolean;
  autostartEnabled: boolean;
}

export interface TrayActionPayload {
  actionType: "toggle_group" | "run_scene";
  targetId: string;
}

export async function getSystemSettings(): Promise<SystemSettings> {
  return invoke<SystemSettings>("get_system_settings");
}

export async function setMinimizeToTray(
  enabled: boolean,
): Promise<SystemSettings> {
  return invoke<SystemSettings>("set_minimize_to_tray", { enabled });
}

export async function setAutostartEnabled(
  enabled: boolean,
): Promise<SystemSettings> {
  return invoke<SystemSettings>("set_autostart_enabled", { enabled });
}

export async function refreshTrayMenu(): Promise<void> {
  await invoke("refresh_tray_menu");
}
