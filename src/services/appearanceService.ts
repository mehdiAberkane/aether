import { invoke } from "@tauri-apps/api/core";

export interface WallpaperPickResult {
  cancelled: boolean;
  dataUrl: string | null;
  fileName: string | null;
}

export async function pickWallpaperDialog(): Promise<WallpaperPickResult> {
  return invoke<WallpaperPickResult>("pick_wallpaper_dialog");
}

export async function getWallpaperDataUrl(): Promise<string | null> {
  return invoke<string | null>("get_wallpaper_data_url");
}

export async function clearWallpaper(): Promise<void> {
  await invoke<void>("clear_wallpaper");
}
