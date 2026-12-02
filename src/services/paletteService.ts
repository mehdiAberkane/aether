import { invoke } from "@tauri-apps/api/core";
import type { DeviceGroup, Scene } from "../types/config";
import type { HaEntity } from "../types/ha";
import type { HaConnectionStatus } from "../types/navigation";

export interface PaletteSnapshot {
  entities: Record<string, HaEntity>;
  groups: DeviceGroup[];
  scenes: Scene[];
  haStatus: HaConnectionStatus;
}

export interface PaletteExecutePayload {
  kind:
    | "entity_toggle"
    | "entity_set"
    | "group_toggle"
    | "group_set"
    | "run_scene"
    | "open_main";
  targetId?: string;
  state?: "on" | "off";
  brightness?: number;
  colorTempKelvin?: number;
  rgbColor?: [number, number, number];
}

export const EMPTY_PALETTE_SNAPSHOT: PaletteSnapshot = {
  entities: {},
  groups: [],
  scenes: [],
  haStatus: "disconnected",
};

export async function toggleCommandPalette(): Promise<void> {
  await invoke<void>("toggle_command_palette");
}

export async function hideCommandPalette(): Promise<void> {
  await invoke<void>("hide_command_palette");
}

export async function updatePaletteSnapshot(
  snapshot: PaletteSnapshot,
): Promise<void> {
  await invoke<void>("update_palette_snapshot", { snapshot });
}

export async function getPaletteSnapshot(): Promise<PaletteSnapshot> {
  return invoke<PaletteSnapshot>("get_palette_snapshot");
}

export async function executePaletteAction(
  payload: PaletteExecutePayload,
): Promise<void> {
  await invoke<void>("execute_palette_action", { payload });
}

export async function openMainWindowFromPalette(): Promise<void> {
  await invoke<void>("open_main_window_from_palette");
}
