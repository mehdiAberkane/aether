import type { CircadianConfig } from "../types/config";
import type { HaEntity } from "../types/ha";
import { percentToBrightness } from "./haEntities";

export const DEFAULT_CIRCADIAN_CONFIG: CircadianConfig = {
  enabled: false,
  entityIds: [],
  minKelvin: 2500,
  maxKelvin: 5200,
  minBrightnessPercent: 35,
  maxBrightnessPercent: 100,
  manualOverrideMinutes: 60,
};

export interface CircadianTarget {
  colorTempKelvin: number;
  brightnessPercent: number;
  brightness255: number;
  /** Facteur solaire normalisé entre 0 (nuit profonde) et 1 (zénith). */
  solarFactor: number;
  phaseLabel: string;
  source: "sun_elevation" | "clock_fallback";
  elevationDeg: number | null;
}

export function resolveCircadianConfig(
  raw?: Partial<CircadianConfig> | null,
): CircadianConfig {
  const minKelvin =
    typeof raw?.minKelvin === "number" && raw.minKelvin >= 1800 && raw.minKelvin <= 4500
      ? Math.round(raw.minKelvin)
      : DEFAULT_CIRCADIAN_CONFIG.minKelvin;
  const maxKelvin =
    typeof raw?.maxKelvin === "number" &&
    raw.maxKelvin >= 3500 &&
    raw.maxKelvin <= 6500 &&
    raw.maxKelvin > minKelvin
      ? Math.round(raw.maxKelvin)
      : Math.max(minKelvin + 500, DEFAULT_CIRCADIAN_CONFIG.maxKelvin);
  const minBrightnessPercent =
    typeof raw?.minBrightnessPercent === "number" &&
    raw.minBrightnessPercent >= 5 &&
    raw.minBrightnessPercent <= 100
      ? Math.round(raw.minBrightnessPercent)
      : DEFAULT_CIRCADIAN_CONFIG.minBrightnessPercent;
  const maxBrightnessPercent =
    typeof raw?.maxBrightnessPercent === "number" &&
    raw.maxBrightnessPercent >= 10 &&
    raw.maxBrightnessPercent <= 100 &&
    raw.maxBrightnessPercent >= minBrightnessPercent
      ? Math.round(raw.maxBrightnessPercent)
      : Math.max(minBrightnessPercent, DEFAULT_CIRCADIAN_CONFIG.maxBrightnessPercent);
  const manualOverrideMinutes =
    typeof raw?.manualOverrideMinutes === "number" &&
    raw.manualOverrideMinutes >= 5 &&
    raw.manualOverrideMinutes <= 480
      ? Math.round(raw.manualOverrideMinutes)
      : DEFAULT_CIRCADIAN_CONFIG.manualOverrideMinutes;

  return {
    enabled: Boolean(raw?.enabled),
    entityIds: Array.isArray(raw?.entityIds) ? raw.entityIds : [],
    minKelvin,
    maxKelvin,
    minBrightnessPercent,
    maxBrightnessPercent,
    manualOverrideMinutes,
  };
}

function smoothStep(t: number): number {
  const clamped = Math.max(0, Math.min(1, t));
  return clamped * clamped * (3 - 2 * clamped);
}

/**
 * Convertit une élévation solaire (en degrés) en facteur 0..1 doux :
 * - <= -6° (crépuscule civil / nuit) -> 0
 * - >= 45° (soleil haut) -> 1
 */
export function solarFactorFromElevation(elevationDeg: number): number {
  const normalized = (elevationDeg + 6) / 51;
  return smoothStep(normalized);
}

/**
 * Courbe de repli basée sur l'heure locale quand `sun.sun.attributes.elevation`
 * n'est pas disponible (lever ~06:30, pic ~13:00, coucher ~21:30).
 */
export function solarFactorFromClock(now: Date): number {
  const hours = now.getHours() + now.getMinutes() / 60;
  if (hours <= 6.5 || hours >= 21.5) {
    return 0;
  }
  const progress = (hours - 6.5) / 15; // 0..1 entre 06:30 et 21:30
  return Math.sin(progress * Math.PI);
}

function describePhase(solarFactor: number, hour: number): string {
  if (solarFactor <= 0.08) return "Nuit — Blanc chaud ambré";
  if (solarFactor >= 0.8) return "Plein jour — Blanc froid dynamique";
  if (hour < 13) return "Matinée — Montée progressive";
  return "Soirée — Transition douce vers le chaud";
}

export function computeCircadianTarget(
  rawConfig: Partial<CircadianConfig> | null | undefined,
  sunEntity?: HaEntity | null,
  now: Date = new Date(),
): CircadianTarget {
  const config = resolveCircadianConfig(rawConfig);
  const rawElevation = sunEntity?.attributes?.elevation;
  const hasElevation =
    typeof rawElevation === "number" && Number.isFinite(rawElevation);

  const solarFactor = hasElevation
    ? solarFactorFromElevation(rawElevation)
    : solarFactorFromClock(now);

  const colorTempKelvin = Math.round(
    config.minKelvin + (config.maxKelvin - config.minKelvin) * solarFactor,
  );
  const brightnessPercent = Math.round(
    config.minBrightnessPercent +
      (config.maxBrightnessPercent - config.minBrightnessPercent) * solarFactor,
  );

  return {
    colorTempKelvin,
    brightnessPercent,
    brightness255: percentToBrightness(brightnessPercent),
    solarFactor: Math.round(solarFactor * 1000) / 1000,
    phaseLabel: describePhase(solarFactor, now.getHours()),
    source: hasElevation ? "sun_elevation" : "clock_fallback",
    elevationDeg: hasElevation ? Math.round(rawElevation * 10) / 10 : null,
  };
}

/**
 * Borne la température Kelvin cible aux capacités matérielles de l'ampoule HA.
 */
export function clampKelvinForEntity(
  targetKelvin: number,
  entity: HaEntity,
): number {
  const minK =
    typeof entity.attributes.min_color_temp_kelvin === "number"
      ? entity.attributes.min_color_temp_kelvin
      : 1800;
  const maxK =
    typeof entity.attributes.max_color_temp_kelvin === "number"
      ? entity.attributes.max_color_temp_kelvin
      : 6500;
  return Math.max(minK, Math.min(maxK, Math.round(targetKelvin)));
}

/**
 * Retourne vrai si l'état courant de l'ampoule diverge significativement de la cible
 * (permet d'éviter les appels redondants et de détecter un changement manuel externe).
 */
export function isLightSignificantlyDifferent(
  entity: HaEntity,
  targetKelvin: number,
  targetBrightness255: number,
): boolean {
  const curK = entity.attributes.color_temp_kelvin;
  const curB = entity.attributes.brightness;
  const kelvinDiff =
    typeof curK === "number" ? Math.abs(curK - targetKelvin) : 999;
  const brightnessDiff =
    typeof curB === "number" ? Math.abs(curB - targetBrightness255) : 255;

  return kelvinDiff > 120 || brightnessDiff > 8;
}

/**
 * Couleur hex approximative pour illustrer visuellement une température Kelvin dans l'UI.
 */
export function kelvinToPreviewHex(kelvin: number): string {
  if (kelvin <= 2700) return "#ffb454";
  if (kelvin <= 3500) return "#ffd28a";
  if (kelvin <= 4400) return "#fff0cc";
  return "#d8ecff";
}
