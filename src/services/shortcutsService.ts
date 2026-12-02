import { invoke } from "@tauri-apps/api/core";

export interface ShortcutSyncReport {
  registeredIds: string[];
  errors: Record<string, string>;
  recordingPaused: boolean;
}

export interface ShortcutTriggeredPayload {
  id: string;
  accelerator: string;
  actionType: "toggle_entity" | "toggle_group" | "run_scene" | "toggle_window";
  targetId?: string | null;
}

export const EMPTY_SHORTCUT_REPORT: ShortcutSyncReport = {
  registeredIds: [],
  errors: {},
  recordingPaused: false,
};

export async function getShortcutSyncStatus(): Promise<ShortcutSyncReport> {
  return invoke<ShortcutSyncReport>("get_shortcut_sync_status");
}

export async function syncGlobalShortcuts(): Promise<ShortcutSyncReport> {
  return invoke<ShortcutSyncReport>("sync_global_shortcuts");
}

export async function setShortcutRecordingMode(
  recording: boolean,
): Promise<ShortcutSyncReport> {
  return invoke<ShortcutSyncReport>("set_shortcut_recording_mode", {
    recording,
  });
}
