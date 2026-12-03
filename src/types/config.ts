export interface DeviceGroup {
  id: string;
  name: string;
  icon?: string | null;
  color?: string | null;
  entityIds: string[];
}

export interface SceneAction {
  entityId: string;
  state: "on" | "off";
  brightness?: number | null;
  colorTempKelvin?: number | null;
  rgbColor?: [number, number, number] | null;
}

export interface Scene {
  id: string;
  name: string;
  icon?: string | null;
  actions: SceneAction[];
}

export interface AutomationTrigger {
  kind: "time" | "entity_state" | "app_start" | "pc_event";
  time?: string | null;
  entityId?: string | null;
  toState?: string | null;
  event?: string | null;
}

export interface AutomationCondition {
  kind: string;
  after?: string | null;
  before?: string | null;
  entityId?: string | null;
  state?: string | null;
}

export interface AutomationAction {
  kind: "entity_set" | "group_set" | "run_scene" | "wait";
  targetId?: string | null;
  state?: string | null;
  brightness?: number | null;
  rgbColor?: [number, number, number] | null;
  delaySeconds?: number | null;
}

export interface AutomationRule {
  id: string;
  name: string;
  enabled: boolean;
  trigger: AutomationTrigger;
  conditions: AutomationCondition[];
  actions: AutomationAction[];
}

export interface ShortcutBinding {
  id: string;
  accelerator: string;
  actionType: "toggle_entity" | "toggle_group" | "run_scene" | "toggle_window";
  targetId?: string | null;
  enabled: boolean;
}

export type PcContextTrigger =
  | "session_locked"
  | "idle"
  | "on_air"
  | "fullscreen"
  | "app_active";

export interface PcContextRule {
  id: string;
  name: string;
  enabled: boolean;
  trigger: PcContextTrigger;
  processFilter?: string | null;
  targetType: "entity" | "group" | "scene";
  targetId: string;
  actionState: "on" | "off";
  brightness?: number | null;
  rgbColor?: [number, number, number] | null;
  restoreOnEnd: boolean;
}

export interface PcContextConfig {
  enabled: boolean;
  idleThresholdMinutes: number;
  rules: PcContextRule[];
}

export type AppearanceFontId = "segoe" | "inter" | "system" | "mono" | "rounded";

export interface AppearancePreferences {
  accentColor: string;
  surfaceColor: string;
  backgroundColor: string;
  fontFamily: AppearanceFontId;
  zoomPercent: number;
  wallpaperDarkness: number;
}

export interface SystemPreferences {
  minimizeToTray: boolean;
}

export interface CircadianConfig {
  enabled: boolean;
  entityIds: string[];
  minKelvin: number;
  maxKelvin: number;
  minBrightnessPercent: number;
  maxBrightnessPercent: number;
  manualOverrideMinutes: number;
}

export type EnergyTariffMode = "base" | "hp_hc";

export interface EnergyConfig {
  tariffMode: EnergyTariffMode;
  /** Tarif Base en millièmes d'euro / kWh (ex. 251 = 0,251 €/kWh). */
  baseRateMilliEur: number;
  /** Tarif Heures Pleines en millièmes d'euro / kWh (ex. 270 = 0,270 €/kWh). */
  peakRateMilliEur: number;
  /** Tarif Heures Creuses en millièmes d'euro / kWh (ex. 207 = 0,207 €/kWh). */
  offPeakRateMilliEur: number;
  offPeakStart: string;
  offPeakEnd: string;
  vitalEntityIds: string[];
  forgottenDeviceAlertEnabled: boolean;
  forgottenPowerThresholdWatts: number;
  forgottenLockedMinutes: number;
  forgottenAutoCutoff: boolean;
}

export interface AetherPortableConfig {
  schemaVersion: number;
  homeAssistantUrl?: string | null;
  system?: SystemPreferences;
  favorites: string[];
  hiddenEntities?: string[];
  groups: DeviceGroup[];
  scenes: Scene[];
  automations: AutomationRule[];
  shortcuts: ShortcutBinding[];
  pcContext?: PcContextConfig;
  appearance?: AppearancePreferences;
  circadian?: CircadianConfig;
  energy?: EnergyConfig;
}

export interface ConfigSummary {
  favoritesCount: number;
  groupsCount: number;
  scenesCount: number;
  automationsCount: number;
  shortcutsCount: number;
}

export interface ExportResult {
  cancelled: boolean;
  filePath: string | null;
  summary: ConfigSummary | null;
}

export interface ImportResult {
  cancelled: boolean;
  filePath: string | null;
  config: AetherPortableConfig | null;
  summary: ConfigSummary | null;
}
