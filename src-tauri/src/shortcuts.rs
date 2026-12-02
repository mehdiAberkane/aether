use crate::config::{ShortcutBinding, load_current_config};
use serde::Serialize;
use std::collections::HashMap;
use std::sync::Mutex;
use tauri::{AppHandle, Emitter, Manager};
use tauri_plugin_global_shortcut::{GlobalShortcutExt, Shortcut, ShortcutState};

pub const SHORTCUT_TRIGGERED_EVENT: &str = "aether:shortcut-triggered";

#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ShortcutTriggeredPayload {
    pub id: String,
    pub accelerator: String,
    pub action_type: String,
    pub target_id: Option<String>,
}

#[derive(Debug, Clone, Default, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ShortcutSyncReport {
    pub registered_ids: Vec<String>,
    pub errors: HashMap<String, String>,
    pub recording_paused: bool,
}

#[derive(Default)]
struct ShortcutRegistryInner {
    bindings_by_shortcut: HashMap<Shortcut, ShortcutBinding>,
    last_report: ShortcutSyncReport,
    recording_paused: bool,
}

#[derive(Default)]
pub struct ShortcutRegistryState {
    inner: Mutex<ShortcutRegistryInner>,
}

impl ShortcutRegistryState {
    fn lookup_binding(&self, shortcut: &Shortcut) -> Option<ShortcutBinding> {
        let guard = self.inner.lock().ok()?;
        if guard.recording_paused {
            return None;
        }
        guard.bindings_by_shortcut.get(shortcut).cloned()
    }

    fn current_report(&self) -> ShortcutSyncReport {
        self.inner
            .lock()
            .map(|guard| guard.last_report.clone())
            .unwrap_or_default()
    }
}

/// Parse une combinaison de touches au format Tauri (ex. "Ctrl+Alt+L", "Shift+F1").
pub fn parse_accelerator(input: &str) -> Result<Shortcut, String> {
    let trimmed = input.trim();
    if trimmed.is_empty() {
        return Err("Combinaison de touches vide.".to_string());
    }
    trimmed
        .parse::<Shortcut>()
        .map_err(|e| format!("Combinaison invalide '{trimmed}' : {e}"))
}

/// Construit le plugin `tauri-plugin-global-shortcut` avec le gestionnaire central d'événements.
pub fn build_plugin() -> tauri::plugin::TauriPlugin<tauri::Wry> {
    tauri_plugin_global_shortcut::Builder::new()
        .with_handler(|app, shortcut, event| {
            if event.state() != ShortcutState::Pressed {
                return;
            }
            let Some(state) = app.try_state::<ShortcutRegistryState>() else {
                return;
            };
            let Some(binding) = state.lookup_binding(shortcut) else {
                return;
            };

            if binding.action_type == "toggle_window" {
                crate::tray::toggle_main_window(app);
                return;
            }
            if binding.action_type == "toggle_palette" {
                crate::palette::toggle_palette_window(app);
                return;
            }

            let _ = app.emit(
                SHORTCUT_TRIGGERED_EVENT,
                ShortcutTriggeredPayload {
                    id: binding.id,
                    accelerator: binding.accelerator,
                    action_type: binding.action_type,
                    target_id: binding.target_id,
                },
            );
        })
        .build()
}

/// Initialise l'état des raccourcis globaux et charge ceux enregistrés dans `portable-config.json`.
pub fn setup_shortcuts(app: &tauri::App) -> tauri::Result<()> {
    app.manage(ShortcutRegistryState::default());
    let handle = app.handle();
    let cfg = load_current_config(handle);
    let _ = sync_shortcuts(handle, &cfg.shortcuts);
    Ok(())
}

/// Synchronise l'enregistrement système des raccourcis globaux avec la liste fournie.
pub fn sync_shortcuts(
    app: &AppHandle,
    bindings: &[ShortcutBinding],
) -> Result<ShortcutSyncReport, String> {
    let Some(state) = app.try_state::<ShortcutRegistryState>() else {
        return Ok(ShortcutSyncReport::default());
    };

    let mut guard = state
        .inner
        .lock()
        .map_err(|_| "Verrou interne des raccourcis indisponible.".to_string())?;

    let manager = app.global_shortcut();
    let _ = manager.unregister_all();
    guard.bindings_by_shortcut.clear();

    if guard.recording_paused {
        let report = ShortcutSyncReport {
            registered_ids: Vec::new(),
            errors: HashMap::new(),
            recording_paused: true,
        };
        guard.last_report = report.clone();
        return Ok(report);
    }

    let mut registered_ids = Vec::new();
    let mut errors = HashMap::new();

    for binding in bindings {
        if !binding.enabled {
            continue;
        }
        match parse_accelerator(&binding.accelerator) {
            Ok(parsed) => {
                if let Some(existing) = guard.bindings_by_shortcut.get(&parsed) {
                    errors.insert(
                        binding.id.clone(),
                        format!(
                            "Conflit interne avec le raccourci '{}' ({}).",
                            existing.accelerator, existing.id
                        ),
                    );
                    continue;
                }
                match manager.register(parsed) {
                    Ok(()) => {
                        guard.bindings_by_shortcut.insert(parsed, binding.clone());
                        registered_ids.push(binding.id.clone());
                    }
                    Err(err) => {
                        errors.insert(
                            binding.id.clone(),
                            format!(
                                "Impossible d'enregistrer '{}' (peut-être déjà utilisé par Windows ou une autre application) : {err}",
                                binding.accelerator
                            ),
                        );
                    }
                }
            }
            Err(err) => {
                errors.insert(binding.id.clone(), err);
            }
        }
    }

    // Enregistre le raccourci universel de la Palette de commandes (Alt+Space) s'il n'est pas déjà pris par un raccourci utilisateur.
    if let Ok(palette_shortcut) = parse_accelerator(crate::palette::DEFAULT_PALETTE_ACCELERATOR)
        && !guard.bindings_by_shortcut.contains_key(&palette_shortcut)
        && manager.register(palette_shortcut).is_ok()
    {
        guard.bindings_by_shortcut.insert(
            palette_shortcut,
            ShortcutBinding {
                id: crate::palette::PALETTE_SHORTCUT_ID.to_string(),
                accelerator: crate::palette::DEFAULT_PALETTE_ACCELERATOR.to_string(),
                action_type: "toggle_palette".to_string(),
                target_id: None,
                enabled: true,
            },
        );
    }

    let report = ShortcutSyncReport {
        registered_ids,
        errors,
        recording_paused: false,
    };
    guard.last_report = report.clone();
    Ok(report)
}

/// Libère proprement tous les raccourcis globaux (appelé à la fermeture d'Aether).
pub fn unregister_all_shortcuts(app: &AppHandle) {
    let _ = app.global_shortcut().unregister_all();
    if let Some(state) = app.try_state::<ShortcutRegistryState>()
        && let Ok(mut guard) = state.inner.lock()
    {
        guard.bindings_by_shortcut.clear();
        guard.last_report.registered_ids.clear();
    }
}

#[tauri::command]
pub fn get_shortcut_sync_status(app: AppHandle) -> ShortcutSyncReport {
    app.try_state::<ShortcutRegistryState>()
        .map(|s| s.current_report())
        .unwrap_or_default()
}

#[tauri::command]
pub fn sync_global_shortcuts(app: AppHandle) -> Result<ShortcutSyncReport, String> {
    let cfg = load_current_config(&app);
    sync_shortcuts(&app, &cfg.shortcuts)
}

#[tauri::command]
pub fn set_shortcut_recording_mode(
    app: AppHandle,
    recording: bool,
) -> Result<ShortcutSyncReport, String> {
    if let Some(state) = app.try_state::<ShortcutRegistryState>() {
        let mut guard = state
            .inner
            .lock()
            .map_err(|_| "Verrou interne des raccourcis indisponible.".to_string())?;
        guard.recording_paused = recording;
    }
    let cfg = load_current_config(&app);
    sync_shortcuts(&app, &cfg.shortcuts)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn parse_accelerator_accepts_common_windows_combos() {
        assert!(parse_accelerator("Ctrl+Alt+L").is_ok());
        assert!(parse_accelerator("Ctrl+Shift+1").is_ok());
        assert!(parse_accelerator("Alt+F4").is_ok());
        assert!(parse_accelerator("Super+Shift+Space").is_ok());
    }

    #[test]
    fn parse_accelerator_rejects_empty_and_invalid_strings() {
        assert!(parse_accelerator("").is_err());
        assert!(parse_accelerator("   ").is_err());
        assert!(parse_accelerator("Ctrl+NotARealKeyName123").is_err());
    }

    #[test]
    fn equivalent_accelerators_parse_to_same_shortcut_key() {
        let a = parse_accelerator("Ctrl+Alt+L").expect("valid");
        let b = parse_accelerator("Alt+Ctrl+L").expect("valid");
        assert_eq!(a, b);
    }

    #[test]
    fn shortcut_payload_serializes_in_camel_case() {
        let payload = ShortcutTriggeredPayload {
            id: "sc-1".to_string(),
            accelerator: "Ctrl+Alt+L".to_string(),
            action_type: "toggle_entity".to_string(),
            target_id: Some("light.bureau".to_string()),
        };
        let json = serde_json::to_string(&payload).expect("serialize");
        assert!(json.contains("\"actionType\":\"toggle_entity\""));
        assert!(json.contains("\"targetId\":\"light.bureau\""));
    }
}
