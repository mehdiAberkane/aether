import type { HaEntity } from "../types/ha";

export type EntityCategory =
  | "all"
  | "lights"
  | "switches"
  | "sensors"
  | "media"
  | "climate"
  | "other";

export interface CategoryMeta {
  id: EntityCategory;
  label: string;
}

export const ENTITY_CATEGORIES: CategoryMeta[] = [
  { id: "all", label: "Tous" },
  { id: "lights", label: "Lumières" },
  { id: "switches", label: "Prises & Inter." },
  { id: "sensors", label: "Capteurs" },
  { id: "media", label: "Média" },
  { id: "climate", label: "Climat" },
  { id: "other", label: "Autres" },
];

export interface ColorPreset {
  name: string;
  rgb: [number, number, number];
}

export const COLOR_PRESETS: ColorPreset[] = [
  { name: "Blanc chaud", rgb: [255, 197, 143] },
  { name: "Blanc neutre", rgb: [255, 241, 224] },
  { name: "Blanc froid", rgb: [214, 236, 255] },
  { name: "Cyan Aether", rgb: [56, 189, 248] },
  { name: "Bleu profond", rgb: [59, 130, 246] },
  { name: "Violet Gaming", rgb: [139, 92, 246] },
  { name: "Magenta", rgb: [236, 72, 153] },
  { name: "Corail", rgb: [244, 63, 94] },
  { name: "Ambre", rgb: [245, 158, 11] },
  { name: "Émeraude", rgb: [16, 185, 129] },
];

export interface LightCapabilities {
  brightness: boolean;
  colorTemp: boolean;
  rgb: boolean;
  minKelvin: number;
  maxKelvin: number;
}

const SWITCH_DOMAINS = new Set([
  "switch",
  "input_boolean",
  "fan",
  "cover",
  "lock",
]);

const TOGGLEABLE_DOMAINS = new Set([
  "light",
  "switch",
  "input_boolean",
  "fan",
  "media_player",
]);

const ACTIVE_STATES = new Set([
  "on",
  "playing",
  "open",
  "heat",
  "cool",
  "heat_cool",
  "auto",
  "fan_only",
  "dry",
]);

export function getEntityDomain(entityId: string): string {
  const idx = entityId.indexOf(".");
  return idx === -1 ? entityId : entityId.slice(0, idx);
}

export const SYSTEM_ENTITY_DOMAINS = new Set<string>([
  "sun",
  "zone",
  "person",
  "weather",
  "conversation",
  "tts",
  "stt",
  "todo",
  "calendar",
  "update",
  "event",
  "persistent_notification",
  "device_tracker",
  "script",
  "automation",
]);

export function isSystemEntity(entityId: string): boolean {
  return SYSTEM_ENTITY_DOMAINS.has(getEntityDomain(entityId));
}

export function getEntityCategory(entityId: string): Exclude<EntityCategory, "all"> {
  const domain = getEntityDomain(entityId);
  if (domain === "light") return "lights";
  if (SWITCH_DOMAINS.has(domain)) return "switches";
  if (domain === "sensor" || domain === "binary_sensor") return "sensors";
  if (domain === "media_player") return "media";
  if (domain === "climate" || domain === "humidifier") return "climate";
  return "other";
}

export function getEntityName(entity: HaEntity): string {
  const friendly = entity.attributes.friendly_name;
  if (typeof friendly === "string" && friendly.trim().length > 0) {
    return friendly.trim();
  }
  return entity.entity_id;
}

export function isEntityUnavailable(entity: HaEntity): boolean {
  return entity.state === "unavailable" || entity.state === "unknown";
}

export function isEntityActive(entity: HaEntity): boolean {
  return ACTIVE_STATES.has(entity.state);
}

export function isEntityToggleable(entity: HaEntity): boolean {
  return TOGGLEABLE_DOMAINS.has(getEntityDomain(entity.entity_id));
}

export function getLightCapabilities(entity: HaEntity): LightCapabilities {
  const modes = Array.isArray(entity.attributes.supported_color_modes)
    ? entity.attributes.supported_color_modes
    : [];

  const colorModes = new Set(["rgb", "rgbw", "rgbww", "hs", "xy"]);
  const hasRgb =
    modes.some((m) => colorModes.has(m)) || Array.isArray(entity.attributes.rgb_color);
  const hasColorTemp =
    modes.includes("color_temp") ||
    typeof entity.attributes.color_temp_kelvin === "number" ||
    typeof entity.attributes.min_color_temp_kelvin === "number";
  const hasBrightness =
    hasRgb ||
    hasColorTemp ||
    modes.includes("brightness") ||
    typeof entity.attributes.brightness === "number";

  const minKelvin =
    typeof entity.attributes.min_color_temp_kelvin === "number" &&
    entity.attributes.min_color_temp_kelvin >= 1000
      ? entity.attributes.min_color_temp_kelvin
      : 2000;
  const maxKelvin =
    typeof entity.attributes.max_color_temp_kelvin === "number" &&
    entity.attributes.max_color_temp_kelvin <= 10000 &&
    entity.attributes.max_color_temp_kelvin > minKelvin
      ? entity.attributes.max_color_temp_kelvin
      : 6500;

  return {
    brightness: hasBrightness,
    colorTemp: hasColorTemp,
    rgb: hasRgb,
    minKelvin,
    maxKelvin,
  };
}

export function brightnessToPercent(brightness?: number): number {
  if (typeof brightness !== "number" || Number.isNaN(brightness)) {
    return 100;
  }
  return Math.max(1, Math.min(100, Math.round((brightness / 255) * 100)));
}

export function percentToBrightness(percent: number): number {
  const clamped = Math.max(1, Math.min(100, percent));
  return Math.max(1, Math.min(255, Math.round((clamped / 100) * 255)));
}

export function rgbToHex(rgb?: [number, number, number]): string {
  if (!rgb || rgb.length !== 3) {
    return "#38bdf8";
  }
  return `#${rgb
    .map((v) =>
      Math.max(0, Math.min(255, Math.round(v)))
        .toString(16)
        .padStart(2, "0"),
    )
    .join("")}`;
}

export function hexToRgb(hex: string): [number, number, number] {
  const cleaned = hex.replace(/^#/, "");
  if (cleaned.length !== 6) {
    return [56, 189, 248];
  }
  const r = Number.parseInt(cleaned.slice(0, 2), 16);
  const g = Number.parseInt(cleaned.slice(2, 4), 16);
  const b = Number.parseInt(cleaned.slice(4, 6), 16);
  if ([r, g, b].some(Number.isNaN)) {
    return [56, 189, 248];
  }
  return [r, g, b];
}

export function formatEntityState(entity: HaEntity): string {
  if (entity.state === "unavailable") return "Indisponible";
  if (entity.state === "unknown") return "Inconnu";

  const domain = getEntityDomain(entity.entity_id);
  const unit =
    typeof entity.attributes.unit_of_measurement === "string"
      ? entity.attributes.unit_of_measurement
      : "";

  if (domain === "sensor") {
    return unit ? `${entity.state} ${unit}` : entity.state;
  }

  if (domain === "binary_sensor") {
    const dc = entity.attributes.device_class;
    if (dc === "door" || dc === "window" || dc === "opening" || dc === "garage_door") {
      return entity.state === "on" ? "Ouvert" : "Fermé";
    }
    if (dc === "motion" || dc === "occupancy" || dc === "presence") {
      return entity.state === "on" ? "Détecté" : "Aucun";
    }
    if (dc === "connectivity") {
      return entity.state === "on" ? "Connecté" : "Déconnecté";
    }
    return entity.state === "on" ? "Actif" : "Inactif";
  }

  if (domain === "light") {
    if (entity.state === "on") {
      if (typeof entity.attributes.brightness === "number") {
        return `Allumée · ${brightnessToPercent(entity.attributes.brightness)} %`;
      }
      return "Allumée";
    }
    return "Éteinte";
  }

  if (domain === "switch" || domain === "input_boolean" || domain === "fan") {
    return entity.state === "on" ? "Allumé" : "Éteint";
  }

  if (domain === "media_player") {
    switch (entity.state) {
      case "playing":
        return "Lecture";
      case "paused":
        return "En pause";
      case "idle":
        return "Inactif";
      case "standby":
        return "Veille";
      case "off":
        return "Éteint";
      default:
        return entity.state;
    }
  }

  if (domain === "climate") {
    const currentTemp = entity.attributes.current_temperature;
    const tempStr =
      typeof currentTemp === "number" ? ` · ${currentTemp} °C` : "";
    return `${entity.state}${tempStr}`;
  }

  return unit ? `${entity.state} ${unit}` : entity.state;
}
