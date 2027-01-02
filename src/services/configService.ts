import { invoke } from "@tauri-apps/api/core";
import type {
  AetherPortableConfig,
  ConfigSummary,
  ExportResult,
  ImportResult,
} from "../types/config";
import { isTauriRuntime } from "../utils/runtime";

const FORBIDDEN_SECRET_KEYS = [
  "token",
  "homeAssistantToken",
  "home_assistant_token",
  "accessToken",
  "access_token",
  "password",
  "secret",
];

export function buildConfigSummary(config: AetherPortableConfig): ConfigSummary {
  return {
    favoritesCount: config.favorites.length,
    groupsCount: config.groups.length,
    scenesCount: config.scenes.length,
    automationsCount: config.automations.length,
    shortcutsCount: config.shortcuts.length,
  };
}

export function parseAndValidateWebPortableConfig(
  rawJson: string,
): AetherPortableConfig {
  let parsed: unknown;
  try {
    parsed = JSON.parse(rawJson);
  } catch {
    throw new Error("Le fichier sélectionné n'est pas un JSON valide.");
  }

  if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
    throw new Error("La configuration JSON doit être un objet.");
  }

  const record = parsed as Record<string, unknown>;
  for (const key of FORBIDDEN_SECRET_KEYS) {
    if (key in record) {
      throw new Error(
        `Champ secret interdit détecté dans le fichier importé (« ${key} »).`,
      );
    }
  }

  if (record.schemaVersion !== 1) {
    throw new Error("Version de schéma non prise en charge (attendu : 1).");
  }

  if (typeof record.homeAssistantUrl !== "string") {
    throw new Error("Le champ homeAssistantUrl est manquant ou invalide.");
  }

  const arrayFields = [
    "favorites",
    "groups",
    "scenes",
    "automations",
    "shortcuts",
  ] as const;
  for (const field of arrayFields) {
    if (!Array.isArray(record[field])) {
      throw new Error(`Le champ « ${field} » doit être une liste.`);
    }
  }

  if (
    record.hiddenEntities !== undefined &&
    (!Array.isArray(record.hiddenEntities) ||
      !record.hiddenEntities.every((item) => typeof item === "string"))
  ) {
    throw new Error("Le champ « hiddenEntities » doit être une liste de textes.");
  }

  return parsed as AetherPortableConfig;
}

export async function getPortableConfig(): Promise<AetherPortableConfig> {
  return invoke<AetherPortableConfig>("get_portable_config");
}

export async function savePortableConfig(
  config: AetherPortableConfig,
): Promise<ConfigSummary> {
  return invoke<ConfigSummary>("save_portable_config", { config });
}

export async function hasConfigBackup(): Promise<boolean> {
  if (!isTauriRuntime()) {
    return false;
  }
  return invoke<boolean>("has_config_backup");
}

export async function restoreConfigBackup(): Promise<AetherPortableConfig> {
  return invoke<AetherPortableConfig>("restore_config_backup");
}

export async function resetCorruptConfig(): Promise<AetherPortableConfig> {
  return invoke<AetherPortableConfig>("reset_corrupt_config");
}

export async function exportConfigDialog(
  fallbackConfig?: AetherPortableConfig,
): Promise<ExportResult> {
  if (isTauriRuntime()) {
    return invoke<ExportResult>("export_config_dialog");
  }

  if (!fallbackConfig) {
    throw new Error("Aucune configuration disponible à exporter en mode navigateur.");
  }

  const fileName = `aether-config-${new Date().toISOString().slice(0, 10)}.json`;
  const json = JSON.stringify(fallbackConfig, null, 2);
  const blob = new Blob([json], { type: "application/json;charset=utf-8" });
  const url = URL.createObjectURL(blob);

  try {
    const anchor = document.createElement("a");
    anchor.href = url;
    anchor.download = fileName;
    document.body.appendChild(anchor);
    anchor.click();
    anchor.remove();
  } finally {
    URL.revokeObjectURL(url);
  }

  return {
    cancelled: false,
    filePath: fileName,
    summary: buildConfigSummary(fallbackConfig),
  };
}

export async function importConfigDialog(): Promise<ImportResult> {
  if (isTauriRuntime()) {
    return invoke<ImportResult>("import_config_dialog");
  }

  return new Promise<ImportResult>((resolve, reject) => {
    const input = document.createElement("input");
    input.type = "file";
    input.accept = "application/json,.json";
    input.style.display = "none";

    let settled = false;
    const cleanup = () => {
      window.removeEventListener("focus", handleWindowFocus);
      input.remove();
    };

    const handleWindowFocus = () => {
      // Si l'utilisateur ferme le sélecteur sans choisir de fichier,
      // l'événement change ne se déclenche pas.
      window.setTimeout(() => {
        if (!settled && (!input.files || input.files.length === 0)) {
          settled = true;
          cleanup();
          resolve({
            cancelled: true,
            filePath: null,
            config: null,
            summary: null,
          });
        }
      }, 300);
    };

    input.addEventListener("change", () => {
      if (settled) return;
      settled = true;
      const file = input.files?.[0];
      cleanup();
      if (!file) {
        resolve({
          cancelled: true,
          filePath: null,
          config: null,
          summary: null,
        });
        return;
      }

      void file
        .text()
        .then((raw) => {
          const config = parseAndValidateWebPortableConfig(raw);
          resolve({
            cancelled: false,
            filePath: file.name,
            config,
            summary: buildConfigSummary(config),
          });
        })
        .catch((err: unknown) => {
          reject(err);
        });
    });

    document.body.appendChild(input);
    window.addEventListener("focus", handleWindowFocus);
    input.click();
  });
}
