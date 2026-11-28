import { invoke } from "@tauri-apps/api/core";
import type {
  AetherPortableConfig,
  ConfigSummary,
  ExportResult,
  ImportResult,
} from "../types/config";

export async function getPortableConfig(): Promise<AetherPortableConfig> {
  return invoke<AetherPortableConfig>("get_portable_config");
}

export async function savePortableConfig(
  config: AetherPortableConfig,
): Promise<ConfigSummary> {
  return invoke<ConfigSummary>("save_portable_config", { config });
}

export async function exportConfigDialog(): Promise<ExportResult> {
  return invoke<ExportResult>("export_config_dialog");
}

export async function importConfigDialog(): Promise<ImportResult> {
  return invoke<ImportResult>("import_config_dialog");
}
