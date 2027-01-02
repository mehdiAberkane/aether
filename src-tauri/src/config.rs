use serde::{Deserialize, Serialize};
use std::collections::HashSet;
use std::fs;
use std::io::Write;
use std::net::{IpAddr, Ipv4Addr, Ipv6Addr};
use std::path::{Path, PathBuf};
use std::sync::Mutex;
use std::sync::atomic::{AtomicU64, Ordering};
use tauri::{AppHandle, Manager};
use tauri_plugin_dialog::DialogExt;
use url::{Host, Url};

pub const CURRENT_SCHEMA_VERSION: u32 = 1;
pub const MAX_IMPORT_BYTES: usize = 2 * 1024 * 1024;
pub const MAX_FAVORITES: usize = 200;
pub const MAX_HIDDEN_ENTITIES: usize = 500;
pub const MAX_GROUPS: usize = 64;
pub const MAX_GROUP_ENTITIES: usize = 64;
pub const MAX_SCENES: usize = 64;
pub const MAX_SCENE_ACTIONS: usize = 64;
pub const MAX_AUTOMATIONS: usize = 64;
pub const MAX_AUTOMATION_CONDITIONS: usize = 16;
pub const MAX_AUTOMATION_ACTIONS: usize = 32;
pub const MAX_SHORTCUTS: usize = 64;
pub const MAX_PC_CONTEXT_RULES: usize = 64;
pub const MAX_CIRCADIAN_ENTITIES: usize = 64;
pub const MAX_VITAL_ENTITIES: usize = 64;
pub const MAX_DELAY_SECONDS: u32 = 3600;
pub const MAX_ICON_LEN: usize = 64;
pub const MAX_COLOR_LEN: usize = 32;
pub const MAX_PROCESS_FILTER_LEN: usize = 128;
const CONFIG_FILE_NAME: &str = "portable-config.json";
const DEFAULT_EXPORT_FILE_NAME: &str = "aether-config.json";

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct SystemPreferences {
    #[serde(default = "default_true")]
    pub minimize_to_tray: bool,
}

fn default_true() -> bool {
    true
}

impl Default for SystemPreferences {
    fn default() -> Self {
        Self {
            minimize_to_tray: true,
        }
    }
}

/// Configuration portable d'Aether.
/// Par sécurité, aucun secret (ex. token Home Assistant) ne fait partie de cette structure.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct AetherPortableConfig {
    pub schema_version: u32,
    #[serde(default)]
    pub home_assistant_url: Option<String>,
    #[serde(default)]
    pub system: SystemPreferences,
    #[serde(default)]
    pub favorites: Vec<String>,
    #[serde(default)]
    pub hidden_entities: Vec<String>,
    #[serde(default)]
    pub groups: Vec<DeviceGroup>,
    #[serde(default)]
    pub scenes: Vec<Scene>,
    #[serde(default)]
    pub automations: Vec<AutomationRule>,
    #[serde(default)]
    pub shortcuts: Vec<ShortcutBinding>,
    #[serde(default)]
    pub pc_context: PcContextConfig,
    #[serde(default)]
    pub appearance: AppearancePreferences,
    #[serde(default)]
    pub circadian: CircadianConfig,
    #[serde(default)]
    pub energy: EnergyConfig,
}

impl Default for AetherPortableConfig {
    fn default() -> Self {
        Self {
            schema_version: CURRENT_SCHEMA_VERSION,
            home_assistant_url: None,
            system: SystemPreferences::default(),
            favorites: Vec::new(),
            hidden_entities: Vec::new(),
            groups: Vec::new(),
            scenes: Vec::new(),
            automations: Vec::new(),
            shortcuts: Vec::new(),
            pc_context: PcContextConfig::default(),
            appearance: AppearancePreferences::default(),
            circadian: CircadianConfig::default(),
            energy: EnergyConfig::default(),
        }
    }
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct DeviceGroup {
    pub id: String,
    pub name: String,
    #[serde(default)]
    pub icon: Option<String>,
    #[serde(default)]
    pub color: Option<String>,
    #[serde(default)]
    pub entity_ids: Vec<String>,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct Scene {
    pub id: String,
    pub name: String,
    #[serde(default)]
    pub icon: Option<String>,
    #[serde(default)]
    pub actions: Vec<SceneAction>,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct SceneAction {
    pub entity_id: String,
    pub state: String,
    #[serde(default)]
    pub brightness: Option<u8>,
    #[serde(default)]
    pub color_temp_kelvin: Option<u16>,
    #[serde(default)]
    pub rgb_color: Option<[u8; 3]>,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct AutomationRule {
    pub id: String,
    pub name: String,
    pub enabled: bool,
    pub trigger: AutomationTrigger,
    #[serde(default)]
    pub conditions: Vec<AutomationCondition>,
    #[serde(default)]
    pub actions: Vec<AutomationAction>,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct AutomationTrigger {
    pub kind: String,
    #[serde(default)]
    pub time: Option<String>,
    #[serde(default)]
    pub entity_id: Option<String>,
    #[serde(default)]
    pub to_state: Option<String>,
    #[serde(default)]
    pub event: Option<String>,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct AutomationCondition {
    pub kind: String,
    #[serde(default)]
    pub after: Option<String>,
    #[serde(default)]
    pub before: Option<String>,
    #[serde(default)]
    pub entity_id: Option<String>,
    #[serde(default)]
    pub state: Option<String>,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct AutomationAction {
    pub kind: String,
    #[serde(default)]
    pub target_id: Option<String>,
    #[serde(default)]
    pub state: Option<String>,
    #[serde(default)]
    pub brightness: Option<u8>,
    #[serde(default)]
    pub rgb_color: Option<[u8; 3]>,
    #[serde(default)]
    pub delay_seconds: Option<u32>,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct ShortcutBinding {
    pub id: String,
    pub accelerator: String,
    pub action_type: String,
    #[serde(default)]
    pub target_id: Option<String>,
    pub enabled: bool,
}

fn default_idle_threshold_minutes() -> u32 {
    5
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct PcContextConfig {
    #[serde(default)]
    pub enabled: bool,
    #[serde(default = "default_idle_threshold_minutes")]
    pub idle_threshold_minutes: u32,
    #[serde(default)]
    pub rules: Vec<PcContextRule>,
}

impl Default for PcContextConfig {
    fn default() -> Self {
        Self {
            enabled: true,
            idle_threshold_minutes: default_idle_threshold_minutes(),
            rules: Vec::new(),
        }
    }
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct PcContextRule {
    pub id: String,
    pub name: String,
    pub enabled: bool,
    pub trigger: String,
    #[serde(default)]
    pub process_filter: Option<String>,
    pub target_type: String,
    pub target_id: String,
    pub action_state: String,
    #[serde(default)]
    pub brightness: Option<u8>,
    #[serde(default)]
    pub rgb_color: Option<[u8; 3]>,
    #[serde(default = "default_true")]
    pub restore_on_end: bool,
}

fn default_accent_color() -> String {
    "#38bdf8".to_string()
}

fn default_surface_color() -> String {
    "#0f1624".to_string()
}

fn default_background_color() -> String {
    "#090d16".to_string()
}

fn default_font_family() -> String {
    "segoe".to_string()
}

fn default_zoom_percent() -> u16 {
    100
}

fn default_wallpaper_darkness() -> u8 {
    65
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct AppearancePreferences {
    #[serde(default = "default_accent_color")]
    pub accent_color: String,
    #[serde(default = "default_surface_color")]
    pub surface_color: String,
    #[serde(default = "default_background_color")]
    pub background_color: String,
    #[serde(default = "default_font_family")]
    pub font_family: String,
    #[serde(default = "default_zoom_percent")]
    pub zoom_percent: u16,
    #[serde(default = "default_wallpaper_darkness")]
    pub wallpaper_darkness: u8,
}

impl Default for AppearancePreferences {
    fn default() -> Self {
        Self {
            accent_color: default_accent_color(),
            surface_color: default_surface_color(),
            background_color: default_background_color(),
            font_family: default_font_family(),
            zoom_percent: default_zoom_percent(),
            wallpaper_darkness: default_wallpaper_darkness(),
        }
    }
}

fn default_min_kelvin() -> u16 {
    2500
}

fn default_max_kelvin() -> u16 {
    5200
}

fn default_min_brightness_percent() -> u8 {
    35
}

fn default_max_brightness_percent() -> u8 {
    100
}

fn default_manual_override_minutes() -> u16 {
    60
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct CircadianConfig {
    #[serde(default)]
    pub enabled: bool,
    #[serde(default)]
    pub entity_ids: Vec<String>,
    #[serde(default = "default_min_kelvin")]
    pub min_kelvin: u16,
    #[serde(default = "default_max_kelvin")]
    pub max_kelvin: u16,
    #[serde(default = "default_min_brightness_percent")]
    pub min_brightness_percent: u8,
    #[serde(default = "default_max_brightness_percent")]
    pub max_brightness_percent: u8,
    #[serde(default = "default_manual_override_minutes")]
    pub manual_override_minutes: u16,
}

impl Default for CircadianConfig {
    fn default() -> Self {
        Self {
            enabled: false,
            entity_ids: Vec::new(),
            min_kelvin: default_min_kelvin(),
            max_kelvin: default_max_kelvin(),
            min_brightness_percent: default_min_brightness_percent(),
            max_brightness_percent: default_max_brightness_percent(),
            manual_override_minutes: default_manual_override_minutes(),
        }
    }
}

fn default_tariff_mode() -> String {
    "base".to_string()
}

fn default_base_rate_milli_eur() -> u32 {
    251
}

fn default_peak_rate_milli_eur() -> u32 {
    270
}

fn default_off_peak_rate_milli_eur() -> u32 {
    207
}

fn default_off_peak_start() -> String {
    "22:00".to_string()
}

fn default_off_peak_end() -> String {
    "06:00".to_string()
}

fn default_forgotten_power_threshold_watts() -> u32 {
    50
}

fn default_forgotten_locked_minutes() -> u16 {
    30
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct EnergyConfig {
    #[serde(default = "default_tariff_mode")]
    pub tariff_mode: String,
    #[serde(default = "default_base_rate_milli_eur")]
    pub base_rate_milli_eur: u32,
    #[serde(default = "default_peak_rate_milli_eur")]
    pub peak_rate_milli_eur: u32,
    #[serde(default = "default_off_peak_rate_milli_eur")]
    pub off_peak_rate_milli_eur: u32,
    #[serde(default = "default_off_peak_start")]
    pub off_peak_start: String,
    #[serde(default = "default_off_peak_end")]
    pub off_peak_end: String,
    #[serde(default)]
    pub vital_entity_ids: Vec<String>,
    #[serde(default = "default_true")]
    pub forgotten_device_alert_enabled: bool,
    #[serde(default = "default_forgotten_power_threshold_watts")]
    pub forgotten_power_threshold_watts: u32,
    #[serde(default = "default_forgotten_locked_minutes")]
    pub forgotten_locked_minutes: u16,
    #[serde(default)]
    pub forgotten_auto_cutoff: bool,
}

impl Default for EnergyConfig {
    fn default() -> Self {
        Self {
            tariff_mode: default_tariff_mode(),
            base_rate_milli_eur: default_base_rate_milli_eur(),
            peak_rate_milli_eur: default_peak_rate_milli_eur(),
            off_peak_rate_milli_eur: default_off_peak_rate_milli_eur(),
            off_peak_start: default_off_peak_start(),
            off_peak_end: default_off_peak_end(),
            vital_entity_ids: Vec::new(),
            forgotten_device_alert_enabled: true,
            forgotten_power_threshold_watts: default_forgotten_power_threshold_watts(),
            forgotten_locked_minutes: default_forgotten_locked_minutes(),
            forgotten_auto_cutoff: false,
        }
    }
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ConfigSummary {
    pub favorites_count: usize,
    pub groups_count: usize,
    pub scenes_count: usize,
    pub automations_count: usize,
    pub shortcuts_count: usize,
}

impl From<&AetherPortableConfig> for ConfigSummary {
    fn from(cfg: &AetherPortableConfig) -> Self {
        Self {
            favorites_count: cfg.favorites.len(),
            groups_count: cfg.groups.len(),
            scenes_count: cfg.scenes.len(),
            automations_count: cfg.automations.len(),
            shortcuts_count: cfg.shortcuts.len(),
        }
    }
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ExportResult {
    pub cancelled: bool,
    pub file_path: Option<String>,
    pub summary: Option<ConfigSummary>,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ImportResult {
    pub cancelled: bool,
    pub file_path: Option<String>,
    pub config: Option<AetherPortableConfig>,
    pub summary: Option<ConfigSummary>,
}

fn is_valid_id(id: &str) -> bool {
    !id.is_empty()
        && id.len() <= 64
        && id
            .bytes()
            .all(|b| b.is_ascii_alphanumeric() || b == b'_' || b == b'-')
}

fn is_valid_entity_id(entity_id: &str) -> bool {
    if entity_id.is_empty() || entity_id.len() > 255 {
        return false;
    }
    let Some((domain, object_id)) = entity_id.split_once('.') else {
        return false;
    };
    !domain.is_empty()
        && !object_id.is_empty()
        && !object_id.contains('.')
        && domain
            .bytes()
            .all(|b| b.is_ascii_lowercase() || b.is_ascii_digit() || b == b'_')
        && object_id
            .bytes()
            .all(|b| b.is_ascii_lowercase() || b.is_ascii_digit() || b == b'_')
}

fn is_valid_hex_color(value: &str) -> bool {
    let bytes = value.as_bytes();
    bytes.len() == 7 && bytes[0] == b'#' && bytes[1..].iter().all(|b| b.is_ascii_hexdigit())
}

fn is_valid_hh_mm(value: &str) -> bool {
    let bytes = value.as_bytes();
    if bytes.len() != 5 || bytes[2] != b':' {
        return false;
    }
    let Ok(hour) = value[0..2].parse::<u8>() else {
        return false;
    };
    let Ok(minute) = value[3..5].parse::<u8>() else {
        return false;
    };
    hour <= 23 && minute <= 59
}

fn is_private_or_local_ip(ip: IpAddr) -> bool {
    match ip {
        IpAddr::V4(v4) => is_private_or_local_v4(v4),
        IpAddr::V6(v6) => is_private_or_local_v6(v6),
    }
}

fn is_private_or_local_v4(ip: Ipv4Addr) -> bool {
    ip.is_loopback() || ip.is_private() || ip.is_link_local()
}

fn is_private_or_local_v6(ip: Ipv6Addr) -> bool {
    let seg0 = ip.segments()[0];
    let is_ula = (seg0 & 0xfe00) == 0xfc00;
    let is_link_local = (seg0 & 0xffc0) == 0xfe80;
    ip.is_loopback() || is_ula || is_link_local
}

fn is_local_domain(domain: &str) -> bool {
    let lower = domain.trim_end_matches('.').to_ascii_lowercase();
    lower == "localhost"
        || lower.ends_with(".local")
        || lower.ends_with(".lan")
        || lower.ends_with(".home")
        || lower.ends_with(".home.arpa")
        || !lower.contains('.')
}

fn validate_url(url: &str) -> Result<(), String> {
    let trimmed = url.trim();
    if trimmed.is_empty() {
        return Ok(());
    }
    if trimmed.len() > 512 {
        return Err("L'URL Home Assistant dépasse 512 caractères.".to_string());
    }
    if trimmed.chars().any(|c| c.is_control() || c.is_whitespace()) {
        return Err(
            "L'URL Home Assistant ne doit pas contenir d'espaces ni de caractères de contrôle."
                .to_string(),
        );
    }

    let parsed =
        Url::parse(trimmed).map_err(|e| format!("L'URL Home Assistant est invalide : {e}"))?;

    let scheme = parsed.scheme();
    if scheme != "http" && scheme != "https" {
        return Err("L'URL Home Assistant doit commencer par http:// ou https://.".to_string());
    }
    if !parsed.username().is_empty() || parsed.password().is_some() {
        return Err(
            "L'URL Home Assistant ne doit pas contenir d'identifiants intégrés.".to_string(),
        );
    }
    if parsed.query().is_some() || parsed.fragment().is_some() {
        return Err(
            "L'URL Home Assistant ne doit pas contenir de paramètres de requête ni de fragment."
                .to_string(),
        );
    }

    let Some(host) = parsed.host() else {
        return Err("L'URL Home Assistant doit contenir un nom d'hôte valide.".to_string());
    };

    if scheme == "http" {
        let allowed_plaintext = match host {
            Host::Domain(d) => is_local_domain(d),
            Host::Ipv4(ip) => is_private_or_local_ip(IpAddr::V4(ip)),
            Host::Ipv6(ip) => is_private_or_local_ip(IpAddr::V6(ip)),
        };
        if !allowed_plaintext {
            return Err(
                "Le protocole HTTP en clair est réservé aux hôtes locaux/privés ; utilisez HTTPS pour un hôte public."
                    .to_string(),
            );
        }
    }

    Ok(())
}

pub fn validate_portable_config(config: &AetherPortableConfig) -> Result<(), String> {
    if config.schema_version != CURRENT_SCHEMA_VERSION {
        return Err(format!(
            "Version de schéma non supportée : {} (attendue : {}).",
            config.schema_version, CURRENT_SCHEMA_VERSION
        ));
    }

    if let Some(url) = &config.home_assistant_url {
        validate_url(url)?;
    }

    if config.favorites.len() > MAX_FAVORITES {
        return Err(format!(
            "Trop de favoris ({}, maximum autorisé : {MAX_FAVORITES}).",
            config.favorites.len()
        ));
    }
    let mut seen_favorites = HashSet::new();
    for fav in &config.favorites {
        if !is_valid_entity_id(fav) {
            return Err(format!("Identifiant d'entité favori invalide : '{fav}'."));
        }
        if !seen_favorites.insert(fav.as_str()) {
            return Err(format!("Favori en doublon détecté : '{fav}'."));
        }
    }

    if config.hidden_entities.len() > MAX_HIDDEN_ENTITIES {
        return Err(format!(
            "Trop d'entités masquées ({}, maximum autorisé : {MAX_HIDDEN_ENTITIES}).",
            config.hidden_entities.len()
        ));
    }
    let mut seen_hidden = HashSet::new();
    for hidden in &config.hidden_entities {
        if !is_valid_entity_id(hidden) {
            return Err(format!(
                "Identifiant d'entité masquée invalide : '{hidden}'."
            ));
        }
        if !seen_hidden.insert(hidden.as_str()) {
            return Err(format!("Entité masquée en doublon détectée : '{hidden}'."));
        }
    }

    if config.groups.len() > MAX_GROUPS {
        return Err(format!(
            "Trop de groupes ({}, maximum autorisé : {MAX_GROUPS}).",
            config.groups.len()
        ));
    }
    let mut seen_groups = HashSet::new();
    for group in &config.groups {
        if !is_valid_id(&group.id) {
            return Err(format!("Identifiant de groupe invalide : '{}'.", group.id));
        }
        if !seen_groups.insert(group.id.as_str()) {
            return Err(format!(
                "Identifiant de groupe en doublon : '{}'.",
                group.id
            ));
        }
        if group.name.trim().is_empty() || group.name.len() > 100 {
            return Err(format!(
                "Nom de groupe invalide pour '{}' (1 à 100 caractères requis).",
                group.id
            ));
        }
        if let Some(icon) = &group.icon
            && (icon.len() > MAX_ICON_LEN || icon.chars().any(char::is_control))
        {
            return Err(format!(
                "Icône de groupe invalide pour '{}' (maximum {MAX_ICON_LEN} caractères sans caractères de contrôle).",
                group.name
            ));
        }
        if let Some(color) = &group.color
            && (color.len() > MAX_COLOR_LEN || color.chars().any(char::is_control))
        {
            return Err(format!(
                "Couleur de groupe invalide pour '{}' (maximum {MAX_COLOR_LEN} caractères sans caractères de contrôle).",
                group.name
            ));
        }
        if group.entity_ids.len() > MAX_GROUP_ENTITIES {
            return Err(format!(
                "Trop d'entités dans le groupe '{}' ({}, maximum autorisé : {MAX_GROUP_ENTITIES}).",
                group.name,
                group.entity_ids.len()
            ));
        }
        let mut seen_entities = HashSet::new();
        for entity_id in &group.entity_ids {
            if !is_valid_entity_id(entity_id) {
                return Err(format!(
                    "Entité invalide '{}' dans le groupe '{}'.",
                    entity_id, group.name
                ));
            }
            if !seen_entities.insert(entity_id.as_str()) {
                return Err(format!(
                    "Entité en doublon '{}' dans le groupe '{}'.",
                    entity_id, group.name
                ));
            }
        }
    }

    if config.scenes.len() > MAX_SCENES {
        return Err(format!(
            "Trop de scènes ({}, maximum autorisé : {MAX_SCENES}).",
            config.scenes.len()
        ));
    }
    let mut seen_scenes = HashSet::new();
    for scene in &config.scenes {
        if !is_valid_id(&scene.id) {
            return Err(format!("Identifiant de scène invalide : '{}'.", scene.id));
        }
        if !seen_scenes.insert(scene.id.as_str()) {
            return Err(format!("Identifiant de scène en doublon : '{}'.", scene.id));
        }
        if scene.name.trim().is_empty() || scene.name.len() > 100 {
            return Err(format!(
                "Nom de scène invalide pour '{}' (1 à 100 caractères requis).",
                scene.id
            ));
        }
        if let Some(icon) = &scene.icon
            && (icon.len() > MAX_ICON_LEN || icon.chars().any(char::is_control))
        {
            return Err(format!(
                "Icône de scène invalide pour '{}' (maximum {MAX_ICON_LEN} caractères sans caractères de contrôle).",
                scene.name
            ));
        }
        if scene.actions.len() > MAX_SCENE_ACTIONS {
            return Err(format!(
                "Trop d'actions dans la scène '{}' ({}, maximum autorisé : {MAX_SCENE_ACTIONS}).",
                scene.name,
                scene.actions.len()
            ));
        }
        for action in &scene.actions {
            if !is_valid_entity_id(&action.entity_id) {
                return Err(format!(
                    "Entité invalide '{}' dans la scène '{}'.",
                    action.entity_id, scene.name
                ));
            }
            if action.state != "on" && action.state != "off" {
                return Err(format!(
                    "État invalide '{}' dans la scène '{}' (attendu : 'on' ou 'off').",
                    action.state, scene.name
                ));
            }
            if let Some(kelvin) = action.color_temp_kelvin
                && !(1000..=10000).contains(&kelvin)
            {
                return Err(format!(
                    "Température de couleur hors limites ({kelvin}K) dans la scène '{}'.",
                    scene.name
                ));
            }
        }
    }

    if config.automations.len() > MAX_AUTOMATIONS {
        return Err(format!(
            "Trop d'automatisations ({}, maximum autorisé : {MAX_AUTOMATIONS}).",
            config.automations.len()
        ));
    }
    let valid_trigger_kinds = ["time", "entity_state", "app_start", "pc_event"];
    let valid_condition_kinds = ["time_range", "entity_state"];
    let valid_action_kinds = ["entity_set", "group_set", "run_scene", "wait"];
    let mut seen_automations = HashSet::new();
    for rule in &config.automations {
        if !is_valid_id(&rule.id) {
            return Err(format!(
                "Identifiant d'automatisation invalide : '{}'.",
                rule.id
            ));
        }
        if !seen_automations.insert(rule.id.as_str()) {
            return Err(format!(
                "Identifiant d'automatisation en doublon : '{}'.",
                rule.id
            ));
        }
        if rule.name.trim().is_empty() || rule.name.len() > 100 {
            return Err(format!(
                "Nom d'automatisation invalide pour '{}' (1 à 100 caractères requis).",
                rule.id
            ));
        }
        if !valid_trigger_kinds.contains(&rule.trigger.kind.as_str()) {
            return Err(format!(
                "Type de déclencheur inconnu '{}' dans '{}'.",
                rule.trigger.kind, rule.name
            ));
        }
        if rule.trigger.kind == "time" {
            let time_val = rule.trigger.time.as_deref().unwrap_or("");
            if !is_valid_hh_mm(time_val) {
                return Err(format!(
                    "Horaire de déclencheur invalide '{time_val}' dans '{}' (format HH:MM requis).",
                    rule.name
                ));
            }
        } else if let Some(time_val) = &rule.trigger.time
            && !is_valid_hh_mm(time_val)
        {
            return Err(format!(
                "Horaire de déclencheur invalide '{time_val}' dans '{}' (format HH:MM requis).",
                rule.name
            ));
        }
        if rule.trigger.kind == "entity_state" {
            let entity_id = rule.trigger.entity_id.as_deref().unwrap_or("");
            if !is_valid_entity_id(entity_id) {
                return Err(format!(
                    "Entité de déclencheur invalide '{entity_id}' dans '{}'.",
                    rule.name
                ));
            }
        } else if let Some(entity_id) = &rule.trigger.entity_id
            && !is_valid_entity_id(entity_id)
        {
            return Err(format!(
                "Entité de déclencheur invalide '{entity_id}' dans '{}'.",
                rule.name
            ));
        }

        if rule.conditions.len() > MAX_AUTOMATION_CONDITIONS {
            return Err(format!(
                "Trop de conditions dans '{}' ({}, maximum autorisé : {MAX_AUTOMATION_CONDITIONS}).",
                rule.name,
                rule.conditions.len()
            ));
        }
        for cond in &rule.conditions {
            if !valid_condition_kinds.contains(&cond.kind.as_str()) {
                return Err(format!(
                    "Type de condition inconnu '{}' dans '{}'.",
                    cond.kind, rule.name
                ));
            }
            if cond.kind == "time_range" {
                let after = cond.after.as_deref().unwrap_or("");
                let before = cond.before.as_deref().unwrap_or("");
                if !is_valid_hh_mm(after) || !is_valid_hh_mm(before) {
                    return Err(format!(
                        "Plage horaire invalide ('{after}' - '{before}') dans '{}' (format HH:MM requis).",
                        rule.name
                    ));
                }
            }
            if cond.kind == "entity_state" {
                let entity_id = cond.entity_id.as_deref().unwrap_or("");
                if !is_valid_entity_id(entity_id) {
                    return Err(format!(
                        "Entité de condition invalide '{entity_id}' dans '{}'.",
                        rule.name
                    ));
                }
            }
        }

        if rule.actions.len() > MAX_AUTOMATION_ACTIONS {
            return Err(format!(
                "Trop d'actions dans '{}' ({}, maximum autorisé : {MAX_AUTOMATION_ACTIONS}).",
                rule.name,
                rule.actions.len()
            ));
        }
        for action in &rule.actions {
            if !valid_action_kinds.contains(&action.kind.as_str()) {
                return Err(format!(
                    "Type d'action inconnu '{}' dans '{}'.",
                    action.kind, rule.name
                ));
            }
            if let Some(delay) = action.delay_seconds
                && delay > MAX_DELAY_SECONDS
            {
                return Err(format!(
                    "Délai trop élevé ({delay} s, maximum autorisé : {MAX_DELAY_SECONDS} s) dans '{}'.",
                    rule.name
                ));
            }
            if let Some(state) = &action.state
                && state != "on"
                && state != "off"
            {
                return Err(format!(
                    "État d'action invalide '{state}' dans '{}' (attendu : 'on' ou 'off').",
                    rule.name
                ));
            }
            match action.kind.as_str() {
                "entity_set" => {
                    let target = action.target_id.as_deref().unwrap_or("");
                    if !is_valid_entity_id(target) {
                        return Err(format!(
                            "Entité cible invalide '{target}' dans '{}'.",
                            rule.name
                        ));
                    }
                }
                "group_set" => {
                    let target = action.target_id.as_deref().unwrap_or("");
                    if !seen_groups.contains(target) {
                        return Err(format!(
                            "Groupe cible introuvable '{target}' dans '{}'.",
                            rule.name
                        ));
                    }
                }
                "run_scene" => {
                    let target = action.target_id.as_deref().unwrap_or("");
                    if !seen_scenes.contains(target) {
                        return Err(format!(
                            "Scène cible introuvable '{target}' dans '{}'.",
                            rule.name
                        ));
                    }
                }
                _ => {}
            }
        }
    }

    if config.shortcuts.len() > MAX_SHORTCUTS {
        return Err(format!(
            "Trop de raccourcis ({}, maximum autorisé : {MAX_SHORTCUTS}).",
            config.shortcuts.len()
        ));
    }
    let valid_shortcut_actions = [
        "toggle_entity",
        "toggle_group",
        "run_scene",
        "toggle_window",
    ];
    let mut seen_shortcuts = HashSet::new();
    let mut seen_accelerators = HashSet::new();
    for shortcut in &config.shortcuts {
        if !is_valid_id(&shortcut.id) {
            return Err(format!(
                "Identifiant de raccourci invalide : '{}'.",
                shortcut.id
            ));
        }
        if !seen_shortcuts.insert(shortcut.id.as_str()) {
            return Err(format!(
                "Identifiant de raccourci en doublon : '{}'.",
                shortcut.id
            ));
        }
        let accel = shortcut.accelerator.trim();
        if accel.is_empty() || accel.len() > 64 {
            return Err(format!(
                "Combinaison de touches invalide pour le raccourci '{}'.",
                shortcut.id
            ));
        }
        if shortcut.enabled && !seen_accelerators.insert(accel.to_ascii_lowercase()) {
            return Err(format!("Raccourci clavier en doublon : '{accel}'."));
        }
        if !valid_shortcut_actions.contains(&shortcut.action_type.as_str()) {
            return Err(format!(
                "Type d'action de raccourci inconnu : '{}'.",
                shortcut.action_type
            ));
        }
        let target = shortcut.target_id.as_deref().map(str::trim).unwrap_or("");
        match shortcut.action_type.as_str() {
            "toggle_window" => {}
            "toggle_entity" => {
                if !is_valid_entity_id(target) {
                    return Err(format!(
                        "Entité cible invalide '{target}' pour le raccourci '{}'.",
                        shortcut.id
                    ));
                }
            }
            "toggle_group" => {
                if !seen_groups.contains(target) {
                    return Err(format!(
                        "Groupe cible introuvable '{target}' pour le raccourci '{}'.",
                        shortcut.id
                    ));
                }
            }
            "run_scene" if !seen_scenes.contains(target) => {
                return Err(format!(
                    "Scène cible introuvable '{target}' pour le raccourci '{}'.",
                    shortcut.id
                ));
            }
            _ => {}
        }
    }

    if !(1..=240).contains(&config.pc_context.idle_threshold_minutes) {
        return Err(format!(
            "Seuil d'inactivité PC invalide : {} min (attendu : 1 à 240).",
            config.pc_context.idle_threshold_minutes
        ));
    }

    if config.pc_context.rules.len() > MAX_PC_CONTEXT_RULES {
        return Err(format!(
            "Trop de règles PC contextuelles ({}, maximum autorisé : {MAX_PC_CONTEXT_RULES}).",
            config.pc_context.rules.len()
        ));
    }
    let valid_pc_triggers = [
        "session_locked",
        "idle",
        "on_air",
        "fullscreen",
        "app_active",
    ];
    let valid_pc_targets = ["entity", "group", "scene"];
    let mut seen_pc_rules = HashSet::new();
    for rule in &config.pc_context.rules {
        if !is_valid_id(&rule.id) {
            return Err(format!(
                "Identifiant de règle PC contextuelle invalide : '{}'.",
                rule.id
            ));
        }
        if !seen_pc_rules.insert(rule.id.as_str()) {
            return Err(format!(
                "Identifiant de règle PC contextuelle en doublon : '{}'.",
                rule.id
            ));
        }
        if rule.name.trim().is_empty() || rule.name.len() > 100 {
            return Err(format!(
                "Nom de règle PC invalide pour '{}' (1 à 100 caractères requis).",
                rule.id
            ));
        }
        if !valid_pc_triggers.contains(&rule.trigger.as_str()) {
            return Err(format!(
                "Déclencheur PC inconnu '{}' dans '{}'.",
                rule.trigger, rule.name
            ));
        }
        if let Some(filter) = &rule.process_filter
            && (filter.len() > MAX_PROCESS_FILTER_LEN || filter.chars().any(char::is_control))
        {
            return Err(format!(
                "Filtre de processus invalide pour '{}' (maximum {MAX_PROCESS_FILTER_LEN} caractères sans caractères de contrôle).",
                rule.name
            ));
        }
        if rule.trigger == "app_active"
            && rule
                .process_filter
                .as_deref()
                .map(str::trim)
                .unwrap_or("")
                .is_empty()
        {
            return Err(format!(
                "Nom de processus requis pour la règle '{}'.",
                rule.name
            ));
        }
        if !valid_pc_targets.contains(&rule.target_type.as_str()) {
            return Err(format!(
                "Type de cible PC inconnu '{}' dans '{}'.",
                rule.target_type, rule.name
            ));
        }
        match rule.target_type.as_str() {
            "entity" => {
                if !is_valid_entity_id(&rule.target_id) {
                    return Err(format!(
                        "Entité cible invalide '{}' dans '{}'.",
                        rule.target_id, rule.name
                    ));
                }
            }
            "group" => {
                if !seen_groups.contains(rule.target_id.as_str()) {
                    return Err(format!(
                        "Groupe cible introuvable '{}' dans '{}'.",
                        rule.target_id, rule.name
                    ));
                }
            }
            "scene" if !seen_scenes.contains(rule.target_id.as_str()) => {
                return Err(format!(
                    "Scène cible introuvable '{}' dans '{}'.",
                    rule.target_id, rule.name
                ));
            }
            _ => {}
        }
        if rule.action_state != "on" && rule.action_state != "off" {
            return Err(format!(
                "État d'action invalide '{}' dans '{}' (attendu : 'on' ou 'off').",
                rule.action_state, rule.name
            ));
        }
    }

    let app = &config.appearance;
    if !is_valid_hex_color(&app.accent_color) {
        return Err(format!(
            "Couleur d'accentuation invalide : '{}' (format #RRGGBB requis).",
            app.accent_color
        ));
    }
    if !is_valid_hex_color(&app.surface_color) {
        return Err(format!(
            "Couleur de surface invalide : '{}' (format #RRGGBB requis).",
            app.surface_color
        ));
    }
    if !is_valid_hex_color(&app.background_color) {
        return Err(format!(
            "Couleur de fond invalide : '{}' (format #RRGGBB requis).",
            app.background_color
        ));
    }
    let valid_fonts = ["segoe", "inter", "system", "mono", "rounded"];
    if !valid_fonts.contains(&app.font_family.as_str()) {
        return Err(format!(
            "Police de caractères inconnue : '{}'.",
            app.font_family
        ));
    }
    if !(80..=130).contains(&app.zoom_percent) {
        return Err(format!(
            "Zoom d'interface hors limites : {} % (attendu : 80 à 130).",
            app.zoom_percent
        ));
    }
    if app.wallpaper_darkness > 100 {
        return Err(format!(
            "Niveau de noirceur invalide : {} % (attendu : 0 à 100).",
            app.wallpaper_darkness
        ));
    }

    let circ = &config.circadian;
    if circ.entity_ids.len() > MAX_CIRCADIAN_ENTITIES {
        return Err(format!(
            "Trop de lampes circadiennes ({}, maximum autorisé : {MAX_CIRCADIAN_ENTITIES}).",
            circ.entity_ids.len()
        ));
    }
    let mut seen_circadian = HashSet::new();
    for entity_id in &circ.entity_ids {
        if !is_valid_entity_id(entity_id) {
            return Err(format!("Entité circadienne invalide : '{entity_id}'."));
        }
        if !seen_circadian.insert(entity_id.as_str()) {
            return Err(format!("Entité circadienne en doublon : '{entity_id}'."));
        }
    }
    if !(1800..=4500).contains(&circ.min_kelvin) {
        return Err(format!(
            "Température circadienne minimale hors limites : {} K (attendu : 1800 à 4500).",
            circ.min_kelvin
        ));
    }
    if !(3500..=6500).contains(&circ.max_kelvin) || circ.min_kelvin >= circ.max_kelvin {
        return Err(format!(
            "Plage circadienne Kelvin invalide : {} K – {} K.",
            circ.min_kelvin, circ.max_kelvin
        ));
    }
    if !(5..=100).contains(&circ.min_brightness_percent)
        || !(10..=100).contains(&circ.max_brightness_percent)
        || circ.min_brightness_percent > circ.max_brightness_percent
    {
        return Err(format!(
            "Plage de luminosité circadienne invalide : {} % – {} %.",
            circ.min_brightness_percent, circ.max_brightness_percent
        ));
    }
    if !(5..=480).contains(&circ.manual_override_minutes) {
        return Err(format!(
            "Durée de pause manuelle circadienne hors limites : {} min (attendu : 5 à 480).",
            circ.manual_override_minutes
        ));
    }

    let energy = &config.energy;
    if energy.tariff_mode != "base" && energy.tariff_mode != "hp_hc" {
        return Err(format!(
            "Mode tarifaire énergie inconnu : '{}' (attendu : 'base' ou 'hp_hc').",
            energy.tariff_mode
        ));
    }
    if energy.base_rate_milli_eur > 5000
        || energy.peak_rate_milli_eur > 5000
        || energy.off_peak_rate_milli_eur > 5000
    {
        return Err("Tarif kWh énergie hors limites (maximum : 5,000 €/kWh).".to_string());
    }
    if !is_valid_hh_mm(&energy.off_peak_start) || !is_valid_hh_mm(&energy.off_peak_end) {
        return Err(format!(
            "Plage Heures Creuses invalide ('{}' - '{}', format HH:MM requis).",
            energy.off_peak_start, energy.off_peak_end
        ));
    }
    if energy.vital_entity_ids.len() > MAX_VITAL_ENTITIES {
        return Err(format!(
            "Trop de prises vitales ({}, maximum autorisé : {MAX_VITAL_ENTITIES}).",
            energy.vital_entity_ids.len()
        ));
    }
    let mut seen_vitals = HashSet::new();
    for entity_id in &energy.vital_entity_ids {
        if !is_valid_entity_id(entity_id) {
            return Err(format!("Prise vitale invalide : '{entity_id}'."));
        }
        if !seen_vitals.insert(entity_id.as_str()) {
            return Err(format!("Prise vitale en doublon : '{entity_id}'."));
        }
    }
    if !(5..=5000).contains(&energy.forgotten_power_threshold_watts) {
        return Err(format!(
            "Seuil de puissance oubliée hors limites : {} W (attendu : 5 à 5000).",
            energy.forgotten_power_threshold_watts
        ));
    }
    if !(1..=480).contains(&energy.forgotten_locked_minutes) {
        return Err(format!(
            "Délai de veille verrouillée hors limites : {} min (attendu : 1 à 480).",
            energy.forgotten_locked_minutes
        ));
    }

    Ok(())
}

/// Migre une valeur JSON de configuration d'un schéma antérieur (< CURRENT_SCHEMA_VERSION)
/// vers CURRENT_SCHEMA_VERSION. Refuse tout schéma supérieur (> CURRENT_SCHEMA_VERSION).
fn migrate_config_value(mut value: serde_json::Value) -> Result<serde_json::Value, String> {
    let obj = value
        .as_object_mut()
        .ok_or_else(|| "Format JSON de configuration invalide : objet JSON attendu.".to_string())?;

    if let Some(version_val) = obj.get("schemaVersion") {
        let version = version_val.as_u64().ok_or_else(|| {
            "Format JSON de configuration invalide : schemaVersion doit être un entier positif."
                .to_string()
        })?;
        if version > u64::from(CURRENT_SCHEMA_VERSION) {
            return Err(format!(
                "Version de schéma non supportée : {version} (attendue : {CURRENT_SCHEMA_VERSION})."
            ));
        }
        if version < u64::from(CURRENT_SCHEMA_VERSION) {
            // Migration depuis un schéma antérieur (ex. v0 -> v1) :
            // met à jour schemaVersion et complète les collections absentes par des listes vides.
            obj.insert(
                "schemaVersion".to_string(),
                serde_json::Value::from(CURRENT_SCHEMA_VERSION),
            );
            for list_key in ["favorites", "groups", "scenes", "automations", "shortcuts"] {
                obj.entry(list_key.to_string())
                    .or_insert_with(|| serde_json::Value::Array(Vec::new()));
            }
        }
    }

    Ok(value)
}

pub fn parse_and_validate_config_bytes(bytes: &[u8]) -> Result<AetherPortableConfig, String> {
    if bytes.len() > MAX_IMPORT_BYTES {
        return Err(format!(
            "Fichier trop volumineux ({} octets, maximum autorisé : {} octets).",
            bytes.len(),
            MAX_IMPORT_BYTES
        ));
    }
    let raw_value: serde_json::Value = serde_json::from_slice(bytes)
        .map_err(|e| format!("Format JSON de configuration invalide : {e}"))?;
    let migrated = migrate_config_value(raw_value)?;
    let config: AetherPortableConfig = serde_json::from_value(migrated)
        .map_err(|e| format!("Format JSON de configuration invalide : {e}"))?;
    validate_portable_config(&config)?;
    Ok(config)
}

pub fn serialize_portable_config(config: &AetherPortableConfig) -> Result<Vec<u8>, String> {
    validate_portable_config(config)?;
    let mut json = serde_json::to_string_pretty(config)
        .map_err(|e| format!("Erreur de sérialisation JSON : {e}"))?;
    json.push('\n');
    let bytes = json.into_bytes();
    if bytes.len() > MAX_IMPORT_BYTES {
        return Err(format!(
            "Configuration trop volumineuse après sérialisation ({} octets, maximum autorisé : {} octets).",
            bytes.len(),
            MAX_IMPORT_BYTES
        ));
    }
    Ok(bytes)
}

pub fn backup_path_for(path: &Path) -> PathBuf {
    let file_name = path
        .file_name()
        .and_then(|n| n.to_str())
        .unwrap_or("portable-config.json");
    path.with_file_name(format!("{file_name}.bak"))
}

fn quarantine_path_for(path: &Path) -> PathBuf {
    let file_name = path
        .file_name()
        .and_then(|n| n.to_str())
        .unwrap_or("portable-config.json");
    let ts = std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .map(|d| d.as_secs())
        .unwrap_or(0);
    let seq = ATOMIC_WRITE_COUNTER.fetch_add(1, Ordering::Relaxed);
    path.with_file_name(format!("{file_name}.corrupt-{ts}-{seq}.json"))
}

/// Empêche d'écraser un fichier local dont la version de schéma est supérieure
/// à celle supportée par cette version d'Aether.
fn ensure_not_overwriting_newer_schema(path: &Path) -> Result<(), String> {
    if !path.exists() {
        return Ok(());
    }
    let Ok(existing_bytes) = fs::read(path) else {
        return Ok(());
    };
    let Ok(val) = serde_json::from_slice::<serde_json::Value>(&existing_bytes) else {
        return Ok(());
    };
    if let Some(version) = val.get("schemaVersion").and_then(|v| v.as_u64())
        && version > u64::from(CURRENT_SCHEMA_VERSION)
    {
        return Err(format!(
            "Refus d'écraser la configuration locale : sa version de schéma ({version}) est plus récente que cette version d'Aether ({CURRENT_SCHEMA_VERSION})."
        ));
    }
    Ok(())
}

static ATOMIC_WRITE_COUNTER: AtomicU64 = AtomicU64::new(0);
static CONFIG_WRITE_LOCK: Mutex<()> = Mutex::new(());

struct TempFileGuard {
    path: Option<PathBuf>,
}

impl TempFileGuard {
    fn new(path: PathBuf) -> Self {
        Self { path: Some(path) }
    }

    fn disarm(&mut self) {
        self.path = None;
    }
}

impl Drop for TempFileGuard {
    fn drop(&mut self) {
        if let Some(path) = self.path.take() {
            let _ = fs::remove_file(path);
        }
    }
}

pub(crate) fn atomic_write(path: &Path, bytes: &[u8]) -> Result<(), String> {
    if let Some(parent) = path.parent() {
        fs::create_dir_all(parent)
            .map_err(|e| format!("Impossible de créer le dossier parent : {e}"))?;
    }
    let file_name = path
        .file_name()
        .and_then(|n| n.to_str())
        .unwrap_or("config");
    let seq = ATOMIC_WRITE_COUNTER.fetch_add(1, Ordering::Relaxed);
    let tmp_path = path.with_file_name(format!(".{file_name}.{}.{seq}.tmp", std::process::id()));
    let mut guard = TempFileGuard::new(tmp_path.clone());

    let mut file = fs::File::create(&tmp_path)
        .map_err(|e| format!("Impossible de créer le fichier temporaire : {e}"))?;
    file.write_all(bytes)
        .and_then(|()| file.sync_all())
        .map_err(|e| format!("Erreur lors de l'écriture du fichier : {e}"))?;
    drop(file);

    fs::rename(&tmp_path, path)
        .map_err(|err| format!("Impossible de remplacer le fichier cible : {err}"))?;
    guard.disarm();

    Ok(())
}

pub fn load_config_from_path(path: &Path) -> Result<AetherPortableConfig, String> {
    if !path.exists() {
        return Ok(AetherPortableConfig::default());
    }
    let bytes =
        fs::read(path).map_err(|e| format!("Impossible de lire la configuration locale : {e}"))?;
    parse_and_validate_config_bytes(&bytes)
}

fn save_config_to_path_unlocked(path: &Path, config: &AetherPortableConfig) -> Result<(), String> {
    ensure_not_overwriting_newer_schema(path)?;
    let bytes = serialize_portable_config(config)?;
    if path.exists() {
        let previous_bytes = fs::read(path).map_err(|e| {
            format!("Impossible de lire la configuration précédente pour sauvegarde .bak : {e}")
        })?;
        atomic_write(&backup_path_for(path), &previous_bytes)?;
    }
    atomic_write(path, &bytes)
}

pub fn save_config_to_path(path: &Path, config: &AetherPortableConfig) -> Result<(), String> {
    let _lock = CONFIG_WRITE_LOCK
        .lock()
        .unwrap_or_else(|poisoned| poisoned.into_inner());
    save_config_to_path_unlocked(path, config)
}

pub fn sync_home_assistant_url_at_path(path: &Path, url: &str) -> Result<(), String> {
    let _lock = CONFIG_WRITE_LOCK
        .lock()
        .unwrap_or_else(|poisoned| poisoned.into_inner());
    let mut cfg = load_config_from_path(path)?;
    cfg.home_assistant_url = Some(url.to_string());
    save_config_to_path_unlocked(path, &cfg)
}

pub fn set_minimize_to_tray_at_path(path: &Path, enabled: bool) -> Result<(), String> {
    let _lock = CONFIG_WRITE_LOCK
        .lock()
        .unwrap_or_else(|poisoned| poisoned.into_inner());
    let mut cfg = load_config_from_path(path)?;
    cfg.system.minimize_to_tray = enabled;
    save_config_to_path_unlocked(path, &cfg)
}

pub fn restore_config_backup_at_path(path: &Path) -> Result<AetherPortableConfig, String> {
    let _lock = CONFIG_WRITE_LOCK
        .lock()
        .unwrap_or_else(|poisoned| poisoned.into_inner());
    let bak = backup_path_for(path);
    if !bak.exists() {
        return Err("Aucune copie de secours (.bak) disponible.".to_string());
    }
    let bak_bytes =
        fs::read(&bak).map_err(|e| format!("Impossible de lire la copie de secours : {e}"))?;
    let cfg = parse_and_validate_config_bytes(&bak_bytes)?;
    if path.exists() {
        let _ = fs::rename(path, quarantine_path_for(path));
    }
    let clean_bytes = serialize_portable_config(&cfg)?;
    atomic_write(path, &clean_bytes)?;
    Ok(cfg)
}

pub fn reset_corrupt_config_at_path(path: &Path) -> Result<AetherPortableConfig, String> {
    let _lock = CONFIG_WRITE_LOCK
        .lock()
        .unwrap_or_else(|poisoned| poisoned.into_inner());
    if path.exists() {
        fs::rename(path, quarantine_path_for(path))
            .map_err(|e| format!("Impossible de mettre de côté le fichier illisible : {e}"))?;
    }
    let default_cfg = AetherPortableConfig::default();
    let bytes = serialize_portable_config(&default_cfg)?;
    atomic_write(path, &bytes)?;
    Ok(default_cfg)
}

pub fn export_config_to_path(
    source_path: &Path,
    export_path: &Path,
) -> Result<ConfigSummary, String> {
    let config = {
        let _lock = CONFIG_WRITE_LOCK
            .lock()
            .unwrap_or_else(|poisoned| poisoned.into_inner());
        load_config_from_path(source_path)?
    };
    let bytes = serialize_portable_config(&config)?;
    atomic_write(export_path, &bytes)?;
    Ok(ConfigSummary::from(&config))
}

pub fn import_config_from_path(
    import_path: &Path,
    target_path: &Path,
) -> Result<AetherPortableConfig, String> {
    let metadata = fs::metadata(import_path)
        .map_err(|e| format!("Impossible d'accéder au fichier sélectionné : {e}"))?;
    if metadata.len() as usize > MAX_IMPORT_BYTES {
        return Err(format!(
            "Fichier trop volumineux ({} octets, maximum autorisé : {} octets).",
            metadata.len(),
            MAX_IMPORT_BYTES
        ));
    }
    let bytes = fs::read(import_path)
        .map_err(|e| format!("Impossible de lire le fichier d'import : {e}"))?;
    let config = parse_and_validate_config_bytes(&bytes)?;
    save_config_to_path(target_path, &config)?;
    Ok(config)
}

fn app_config_file_path(app: &AppHandle) -> Result<PathBuf, String> {
    let dir = app
        .path()
        .app_config_dir()
        .map_err(|e| format!("Impossible de résoudre le dossier de configuration : {e}"))?;
    Ok(dir.join(CONFIG_FILE_NAME))
}

pub(crate) fn sync_home_assistant_url(app: &AppHandle, url: &str) -> Result<(), String> {
    let path = app_config_file_path(app)?;
    sync_home_assistant_url_at_path(&path, url)
}

pub(crate) fn load_current_config(app: &AppHandle) -> AetherPortableConfig {
    app_config_file_path(app)
        .ok()
        .and_then(|path| load_config_from_path(&path).ok())
        .unwrap_or_default()
}

pub(crate) fn set_minimize_to_tray_in_config(app: &AppHandle, enabled: bool) -> Result<(), String> {
    let path = app_config_file_path(app)?;
    set_minimize_to_tray_at_path(&path, enabled)
}

#[tauri::command]
pub fn has_config_backup(app: AppHandle) -> Result<bool, String> {
    let path = app_config_file_path(&app)?;
    Ok(backup_path_for(&path).exists())
}

#[tauri::command]
pub fn restore_config_backup(app: AppHandle) -> Result<AetherPortableConfig, String> {
    let path = app_config_file_path(&app)?;
    restore_config_backup_at_path(&path)
}

#[tauri::command]
pub fn reset_corrupt_config(app: AppHandle) -> Result<AetherPortableConfig, String> {
    let path = app_config_file_path(&app)?;
    reset_corrupt_config_at_path(&path)
}

#[tauri::command]
pub fn get_portable_config(app: AppHandle) -> Result<AetherPortableConfig, String> {
    let path = app_config_file_path(&app)?;
    load_config_from_path(&path)
}

#[tauri::command]
pub fn save_portable_config(
    app: AppHandle,
    config: AetherPortableConfig,
) -> Result<ConfigSummary, String> {
    let path = app_config_file_path(&app)?;
    save_config_to_path(&path, &config)?;
    crate::tray::sync_minimize_to_tray_state(&app, config.system.minimize_to_tray);
    let _ = crate::tray::rebuild_tray_menu(&app);
    let _ = crate::shortcuts::sync_shortcuts(&app, &config.shortcuts);
    crate::pc_context::sync_idle_threshold(&app, config.pc_context.idle_threshold_minutes);
    Ok(ConfigSummary::from(&config))
}

#[tauri::command]
pub async fn export_config_dialog(app: AppHandle) -> Result<ExportResult, String> {
    let source_path = app_config_file_path(&app)?;
    let app_clone = app.clone();

    let selected = tauri::async_runtime::spawn_blocking(move || {
        app_clone
            .dialog()
            .file()
            .set_title("Exporter la configuration Aether")
            .set_file_name(DEFAULT_EXPORT_FILE_NAME)
            .add_filter("Configuration Aether (JSON)", &["json"])
            .blocking_save_file()
    })
    .await
    .map_err(|e| format!("Erreur de la boîte de dialogue d'export : {e}"))?;

    let Some(file_path) = selected else {
        return Ok(ExportResult {
            cancelled: true,
            file_path: None,
            summary: None,
        });
    };

    let dest = file_path
        .into_path()
        .map_err(|e| format!("Chemin de destination invalide : {e}"))?;
    let dest_for_io = dest.clone();
    let summary = tauri::async_runtime::spawn_blocking(move || {
        export_config_to_path(&source_path, &dest_for_io)
    })
    .await
    .map_err(|e| format!("Erreur interne lors de l'export : {e}"))??;

    Ok(ExportResult {
        cancelled: false,
        file_path: Some(dest.to_string_lossy().into_owned()),
        summary: Some(summary),
    })
}

#[tauri::command]
pub async fn import_config_dialog(app: AppHandle) -> Result<ImportResult, String> {
    let target_path = app_config_file_path(&app)?;
    let app_clone = app.clone();

    let selected = tauri::async_runtime::spawn_blocking(move || {
        app_clone
            .dialog()
            .file()
            .set_title("Importer une configuration Aether")
            .add_filter("Configuration Aether (JSON)", &["json"])
            .blocking_pick_file()
    })
    .await
    .map_err(|e| format!("Erreur de la boîte de dialogue d'import : {e}"))?;

    let Some(file_path) = selected else {
        return Ok(ImportResult {
            cancelled: true,
            file_path: None,
            config: None,
            summary: None,
        });
    };

    let src = file_path
        .into_path()
        .map_err(|e| format!("Chemin de fichier invalide : {e}"))?;
    let src_for_io = src.clone();
    let config = tauri::async_runtime::spawn_blocking(move || {
        import_config_from_path(&src_for_io, &target_path)
    })
    .await
    .map_err(|e| format!("Erreur interne lors de l'import : {e}"))??;
    crate::tray::sync_minimize_to_tray_state(&app, config.system.minimize_to_tray);
    let _ = crate::tray::rebuild_tray_menu(&app);
    let _ = crate::shortcuts::sync_shortcuts(&app, &config.shortcuts);
    crate::pc_context::sync_idle_threshold(&app, config.pc_context.idle_threshold_minutes);
    let summary = ConfigSummary::from(&config);

    Ok(ImportResult {
        cancelled: false,
        file_path: Some(src.to_string_lossy().into_owned()),
        config: Some(config),
        summary: Some(summary),
    })
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::time::{SystemTime, UNIX_EPOCH};

    fn unique_temp_dir(name: &str) -> PathBuf {
        let nanos = SystemTime::now()
            .duration_since(UNIX_EPOCH)
            .expect("clock")
            .as_nanos();
        let dir = std::env::temp_dir().join(format!("aether-test-{name}-{nanos}"));
        fs::create_dir_all(&dir).expect("create temp dir");
        dir
    }

    fn sample_config() -> AetherPortableConfig {
        AetherPortableConfig {
            schema_version: CURRENT_SCHEMA_VERSION,
            home_assistant_url: Some("http://localhost:8123".to_string()),
            system: SystemPreferences::default(),
            favorites: vec![
                "light.bureau_govee".to_string(),
                "switch.prise_meross".to_string(),
            ],
            hidden_entities: vec!["sun.sun".to_string()],
            groups: vec![DeviceGroup {
                id: "grp-bureau".to_string(),
                name: "Bureau".to_string(),
                icon: Some("lamp".to_string()),
                color: Some("#38bdf8".to_string()),
                entity_ids: vec![
                    "light.bureau_govee".to_string(),
                    "light.plafond_yeelight".to_string(),
                    "switch.prise_meross".to_string(),
                ],
            }],
            scenes: vec![Scene {
                id: "scene-gaming".to_string(),
                name: "Ambiance Gaming".to_string(),
                icon: Some("gamepad".to_string()),
                actions: vec![SceneAction {
                    entity_id: "light.bureau_govee".to_string(),
                    state: "on".to_string(),
                    brightness: Some(200),
                    color_temp_kelvin: None,
                    rgb_color: Some([120, 40, 255]),
                }],
            }],
            automations: vec![AutomationRule {
                id: "auto-nuit".to_string(),
                name: "Extinction nocturne".to_string(),
                enabled: true,
                trigger: AutomationTrigger {
                    kind: "time".to_string(),
                    time: Some("23:30".to_string()),
                    entity_id: None,
                    to_state: None,
                    event: None,
                },
                conditions: vec![],
                actions: vec![AutomationAction {
                    kind: "group_set".to_string(),
                    target_id: Some("grp-bureau".to_string()),
                    state: Some("off".to_string()),
                    brightness: None,
                    rgb_color: None,
                    delay_seconds: None,
                }],
            }],
            shortcuts: vec![ShortcutBinding {
                id: "sc-bureau".to_string(),
                accelerator: "Ctrl+Alt+L".to_string(),
                action_type: "toggle_group".to_string(),
                target_id: Some("grp-bureau".to_string()),
                enabled: true,
            }],
            pc_context: PcContextConfig {
                enabled: true,
                idle_threshold_minutes: 5,
                rules: vec![PcContextRule {
                    id: "pc-on-air".to_string(),
                    name: "Voyant On-Air".to_string(),
                    enabled: true,
                    trigger: "on_air".to_string(),
                    process_filter: None,
                    target_type: "entity".to_string(),
                    target_id: "light.bureau_govee".to_string(),
                    action_state: "on".to_string(),
                    brightness: Some(255),
                    rgb_color: Some([255, 32, 32]),
                    restore_on_end: true,
                }],
            },
            appearance: AppearancePreferences::default(),
            circadian: CircadianConfig::default(),
            energy: EnergyConfig::default(),
        }
    }

    #[test]
    fn export_and_reimport_roundtrip_restores_full_config_without_secrets() {
        let dir = unique_temp_dir("roundtrip");
        let source = dir.join("local-a.json");
        let exported = dir.join("backup.json");
        let target = dir.join("local-b.json");

        let original = sample_config();
        save_config_to_path(&source, &original).expect("save source");

        let summary = export_config_to_path(&source, &exported).expect("export");
        assert_eq!(summary.favorites_count, 2);
        assert_eq!(summary.groups_count, 1);
        assert_eq!(summary.scenes_count, 1);
        assert_eq!(summary.automations_count, 1);
        assert_eq!(summary.shortcuts_count, 1);

        let raw_export = fs::read_to_string(&exported).expect("read exported json");
        assert!(!raw_export.to_ascii_lowercase().contains("token"));
        assert!(!raw_export.to_ascii_lowercase().contains("password"));

        let restored = import_config_from_path(&exported, &target).expect("import");
        assert_eq!(restored, original);

        let reloaded = load_config_from_path(&target).expect("reload");
        assert_eq!(reloaded, original);

        let _ = fs::remove_dir_all(&dir);
    }

    #[test]
    fn import_rejects_unknown_secret_fields() {
        let payload = br#"{
            "schemaVersion": 1,
            "homeAssistantUrl": "http://localhost:8123",
            "homeAssistantToken": "eyJ-secret-should-be-rejected",
            "favorites": [],
            "groups": [],
            "scenes": [],
            "automations": [],
            "shortcuts": []
        }"#;

        let err = parse_and_validate_config_bytes(payload).expect_err("must reject unknown field");
        assert!(err.contains("Format JSON de configuration invalide"));
    }

    #[test]
    fn import_rejects_invalid_schema_version() {
        let payload = br#"{
            "schemaVersion": 99,
            "favorites": [],
            "groups": [],
            "scenes": [],
            "automations": [],
            "shortcuts": []
        }"#;

        let err = parse_and_validate_config_bytes(payload).expect_err("must reject bad version");
        assert!(err.contains("Version de schéma non supportée"));
    }

    #[test]
    fn import_rejects_url_with_embedded_credentials() {
        let mut cfg = sample_config();
        cfg.home_assistant_url = Some("http://user:pass@localhost:8123".to_string());
        let err = validate_portable_config(&cfg).expect_err("must reject credentials in URL");
        assert!(err.contains("identifiants"));
    }

    #[test]
    fn import_rejects_duplicate_shortcuts_and_invalid_entity_id() {
        let mut cfg = sample_config();
        cfg.shortcuts.push(ShortcutBinding {
            id: "sc-dup".to_string(),
            accelerator: "ctrl+alt+l".to_string(),
            action_type: "toggle_window".to_string(),
            target_id: None,
            enabled: true,
        });
        let err = validate_portable_config(&cfg).expect_err("must reject duplicate accelerator");
        assert!(err.contains("doublon"));

        let mut cfg2 = sample_config();
        cfg2.favorites.push("INVALID ENTITY".to_string());
        let err2 = validate_portable_config(&cfg2).expect_err("must reject invalid entity_id");
        assert!(err2.contains("favori invalide"));
    }

    #[test]
    fn atomic_write_overwrites_existing_file_cleanly() {
        let dir = unique_temp_dir("overwrite");
        let file = dir.join("config.json");

        let first = AetherPortableConfig::default();
        save_config_to_path(&file, &first).expect("first write");

        let second = sample_config();
        save_config_to_path(&file, &second).expect("second write");

        let loaded = load_config_from_path(&file).expect("load overwritten");
        assert_eq!(loaded, second);

        let _ = fs::remove_dir_all(&dir);
    }

    #[test]
    fn validate_url_rejects_malformed_query_fragment_and_public_http() {
        assert!(validate_url("http://localhost:8123").is_ok());
        assert!(validate_url("http://192.168.1.50:8123").is_ok());
        assert!(validate_url("http://homeassistant.local:8123").is_ok());
        assert!(validate_url("https://home.example.com").is_ok());

        assert!(validate_url("http://8.8.8.8:8123").is_err());
        assert!(validate_url("http://home.example.com:8123").is_err());
        assert!(validate_url("https://home.example.com?token=abc").is_err());
        assert!(validate_url("https://home.example.com#frag").is_err());
        assert!(validate_url("http://localhost:99999").is_err());
        assert!(validate_url("http://local host:8123").is_err());
    }

    #[test]
    fn validate_rejects_excessive_collections_and_delay_seconds() {
        let mut cfg = sample_config();
        cfg.favorites = (0..=MAX_FAVORITES)
            .map(|i| format!("light.lamp_{i}"))
            .collect();
        assert!(validate_portable_config(&cfg).is_err());

        let mut cfg_delay = sample_config();
        cfg_delay.automations[0].actions.push(AutomationAction {
            kind: "wait".to_string(),
            target_id: None,
            state: None,
            brightness: None,
            rgb_color: None,
            delay_seconds: Some(MAX_DELAY_SECONDS + 1),
        });
        assert!(validate_portable_config(&cfg_delay).is_err());
    }

    #[test]
    fn validate_rejects_invalid_conditions_times_and_broken_references() {
        let mut cfg_time = sample_config();
        cfg_time.automations[0].trigger.time = Some("25:99".to_string());
        assert!(validate_portable_config(&cfg_time).is_err());

        let mut cfg_cond = sample_config();
        cfg_cond.automations[0]
            .conditions
            .push(AutomationCondition {
                kind: "time_range".to_string(),
                after: Some("18:00".to_string()),
                before: Some("99:00".to_string()),
                entity_id: None,
                state: None,
            });
        assert!(validate_portable_config(&cfg_cond).is_err());

        let mut cfg_ref_auto = sample_config();
        cfg_ref_auto.automations[0].actions[0].target_id = Some("grp-inexistant".to_string());
        assert!(validate_portable_config(&cfg_ref_auto).is_err());

        let mut cfg_ref_sc = sample_config();
        cfg_ref_sc.shortcuts[0].target_id = Some("grp-inexistant".to_string());
        assert!(validate_portable_config(&cfg_ref_sc).is_err());

        let mut cfg_ref_pc = sample_config();
        cfg_ref_pc.pc_context.rules[0].target_type = "scene".to_string();
        cfg_ref_pc.pc_context.rules[0].target_id = "scene-inexistante".to_string();
        assert!(validate_portable_config(&cfg_ref_pc).is_err());
    }

    #[test]
    fn validate_rejects_invalid_appearance_preferences() {
        let mut cfg_hex = sample_config();
        cfg_hex.appearance.accent_color = "sky-500".to_string();
        assert!(validate_portable_config(&cfg_hex).is_err());

        let mut cfg_font = sample_config();
        cfg_font.appearance.font_family = "ComicSans".to_string();
        assert!(validate_portable_config(&cfg_font).is_err());

        let mut cfg_zoom = sample_config();
        cfg_zoom.appearance.zoom_percent = 200;
        assert!(validate_portable_config(&cfg_zoom).is_err());

        let mut cfg_dark = sample_config();
        cfg_dark.appearance.wallpaper_darkness = 120;
        assert!(validate_portable_config(&cfg_dark).is_err());
    }

    #[test]
    fn validate_rejects_invalid_and_duplicate_hidden_entities() {
        let mut cfg_bad = sample_config();
        cfg_bad.hidden_entities.push("NOT VALID".to_string());
        assert!(validate_portable_config(&cfg_bad).is_err());

        let mut cfg_dup = sample_config();
        cfg_dup.hidden_entities.push("sun.sun".to_string());
        assert!(validate_portable_config(&cfg_dup).is_err());
    }

    #[test]
    fn atomic_write_concurrent_saves_never_collide_or_leave_tmp_files() {
        let dir = unique_temp_dir("concurrent");
        let file = dir.join("portable-config.json");

        let mut handles = Vec::new();
        for worker in 0..8usize {
            let path = file.clone();
            handles.push(std::thread::spawn(move || {
                for iter in 0..10usize {
                    let mut cfg = sample_config();
                    cfg.favorites = vec![format!("light.worker_{worker}_{iter}")];
                    save_config_to_path(&path, &cfg).expect("concurrent save should succeed");
                }
            }));
        }

        for handle in handles {
            handle.join().expect("worker thread panicked");
        }

        let loaded = load_config_from_path(&file).expect("final config must be valid JSON");
        assert_eq!(loaded.favorites.len(), 1);

        let leftover_tmps: Vec<_> = fs::read_dir(&dir)
            .expect("read temp dir")
            .filter_map(|e| e.ok())
            .filter(|e| e.file_name().to_string_lossy().ends_with(".tmp"))
            .collect();
        assert!(
            leftover_tmps.is_empty(),
            "aucun fichier .tmp orphelin ne doit subsister : {leftover_tmps:?}"
        );

        let _ = fs::remove_dir_all(&dir);
    }

    #[test]
    fn atomic_write_cleans_up_tmp_file_when_rename_fails() {
        let dir = unique_temp_dir("rename_fail");
        let target_is_dir = dir.join("already-a-directory");
        fs::create_dir_all(&target_is_dir).expect("create blocking directory");

        let res = atomic_write(&target_is_dir, b"{}");
        assert!(
            res.is_err(),
            "atomic_write doit échouer si la cible est un dossier"
        );

        let leftover_tmps: Vec<_> = fs::read_dir(&dir)
            .expect("read temp dir")
            .filter_map(|e| e.ok())
            .filter(|e| e.file_name().to_string_lossy().ends_with(".tmp"))
            .collect();
        assert!(
            leftover_tmps.is_empty(),
            "le fichier .tmp doit être nettoyé en cas d'échec de rename : {leftover_tmps:?}"
        );

        let _ = fs::remove_dir_all(&dir);
    }

    #[test]
    fn validate_rejects_invalid_circadian_config() {
        let mut cfg_kelvin = sample_config();
        cfg_kelvin.circadian.min_kelvin = 4500;
        cfg_kelvin.circadian.max_kelvin = 4000;
        assert!(validate_portable_config(&cfg_kelvin).is_err());

        let mut cfg_override = sample_config();
        cfg_override.circadian.manual_override_minutes = 1;
        assert!(validate_portable_config(&cfg_override).is_err());

        let mut cfg_dup = sample_config();
        cfg_dup.circadian.entity_ids = vec![
            "light.bureau_govee".to_string(),
            "light.bureau_govee".to_string(),
        ];
        assert!(validate_portable_config(&cfg_dup).is_err());
    }

    #[test]
    fn validate_rejects_invalid_energy_config() {
        let mut cfg_mode = sample_config();
        cfg_mode.energy.tariff_mode = "tempo_inconnu".to_string();
        assert!(validate_portable_config(&cfg_mode).is_err());

        let mut cfg_time = sample_config();
        cfg_time.energy.off_peak_start = "25:00".to_string();
        assert!(validate_portable_config(&cfg_time).is_err());

        let mut cfg_vital = sample_config();
        cfg_vital.energy.vital_entity_ids = vec![
            "switch.prise_meross".to_string(),
            "switch.prise_meross".to_string(),
        ];
        assert!(validate_portable_config(&cfg_vital).is_err());
    }

    #[test]
    fn invalid_config_file_is_never_overwritten_by_url_or_tray_sync() {
        let dir = unique_temp_dir("invalid-sync");
        let path = dir.join("portable-config.json");
        let corrupt_bytes = b"{ \"schemaVersion\": 1, \"champInconnu\": true, invalid".to_vec();
        fs::write(&path, &corrupt_bytes).expect("write corrupt file");

        assert!(sync_home_assistant_url_at_path(&path, "http://localhost:8123").is_err());
        assert_eq!(fs::read(&path).expect("read after url sync"), corrupt_bytes);

        assert!(set_minimize_to_tray_at_path(&path, false).is_err());
        assert_eq!(
            fs::read(&path).expect("read after tray sync"),
            corrupt_bytes
        );

        let _ = fs::remove_dir_all(&dir);
    }

    #[test]
    fn save_creates_backup_and_restore_recovers_previous_version() {
        let dir = unique_temp_dir("backup-restore");
        let path = dir.join("portable-config.json");

        let mut v1 = sample_config();
        v1.favorites = vec!["light.bureau_govee".to_string()];
        save_config_to_path(&path, &v1).expect("save v1");
        assert!(!backup_path_for(&path).exists());

        let mut v2 = v1.clone();
        v2.favorites.push("switch.prise_meross".to_string());
        save_config_to_path(&path, &v2).expect("save v2");

        // La version précédente v1 doit exister dans .bak
        let bak_path = backup_path_for(&path);
        assert!(bak_path.exists());
        let bak_cfg = load_config_from_path(&bak_path).expect("load bak");
        assert_eq!(bak_cfg, v1);

        // Si le fichier principal est corrompu ensuite, restore_config_backup_at_path restaure v1
        fs::write(&path, b"corrupt json").expect("corrupt main file");
        let restored = restore_config_backup_at_path(&path).expect("restore backup");
        assert_eq!(restored, v1);
        assert_eq!(load_config_from_path(&path).expect("reload restored"), v1);

        let _ = fs::remove_dir_all(&dir);
    }

    #[test]
    fn lower_schema_is_migrated_and_higher_schema_is_never_overwritten() {
        let dir = unique_temp_dir("schema-migration");
        let path = dir.join("portable-config.json");

        // Schéma inférieur (v0) migré automatiquement vers v1
        let v0_payload = br#"{
            "schemaVersion": 0,
            "homeAssistantUrl": "http://localhost:8123",
            "favorites": ["light.bureau"]
        }"#;
        let migrated = parse_and_validate_config_bytes(v0_payload).expect("migrate v0");
        assert_eq!(migrated.schema_version, CURRENT_SCHEMA_VERSION);
        assert_eq!(migrated.favorites, vec!["light.bureau".to_string()]);

        // Schéma supérieur (v2) : refusé à la lecture ET jamais écrasé à l'écriture
        let v2_bytes = br#"{
            "schemaVersion": 2,
            "homeAssistantUrl": "http://localhost:8123",
            "favorites": [],
            "groups": [],
            "scenes": [],
            "automations": [],
            "shortcuts": []
        }"#
        .to_vec();
        fs::write(&path, &v2_bytes).expect("write v2");

        assert!(load_config_from_path(&path).is_err());
        let err = save_config_to_path(&path, &sample_config())
            .expect_err("must refuse overwriting newer schema");
        assert!(err.contains("plus récente"));
        assert_eq!(fs::read(&path).expect("v2 untouched"), v2_bytes);

        let _ = fs::remove_dir_all(&dir);
    }

    #[test]
    fn validate_enforces_free_string_bounds_and_written_file_is_always_readable() {
        let mut bad_icon = sample_config();
        bad_icon.groups[0].icon = Some("x".repeat(MAX_ICON_LEN + 1));
        assert!(validate_portable_config(&bad_icon).is_err());

        let mut bad_color = sample_config();
        bad_color.groups[0].color = Some("#".repeat(MAX_COLOR_LEN + 1));
        assert!(validate_portable_config(&bad_color).is_err());

        let mut bad_scene_icon = sample_config();
        bad_scene_icon.scenes[0].icon = Some("bad\nicon".to_string());
        assert!(validate_portable_config(&bad_scene_icon).is_err());

        let mut bad_filter = sample_config();
        bad_filter.pc_context.rules.push(PcContextRule {
            id: "pc-1".to_string(),
            name: "App".to_string(),
            enabled: true,
            trigger: "app_active".to_string(),
            process_filter: Some("a".repeat(MAX_PROCESS_FILTER_LEN + 1)),
            target_type: "entity".to_string(),
            target_id: "light.bureau_govee".to_string(),
            action_state: "on".to_string(),
            brightness: None,
            rgb_color: None,
            restore_on_end: false,
        });
        assert!(validate_portable_config(&bad_filter).is_err());

        // Tout fichier sérialisé avec succès respecte MAX_IMPORT_BYTES et se relit immédiatement
        let serialized = serialize_portable_config(&sample_config()).expect("serialize");
        assert!(serialized.len() <= MAX_IMPORT_BYTES);
        let reparsed = parse_and_validate_config_bytes(&serialized).expect("reparse");
        assert_eq!(reparsed, sample_config());
    }
}
