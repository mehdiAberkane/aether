import type { EnergyConfig } from "../types/config";
import type { HaEntity } from "../types/ha";
import { getEntityDomain, getEntityName, isEntityUnavailable } from "./haEntities";

export const DEFAULT_ENERGY_CONFIG: EnergyConfig = {
  tariffMode: "base",
  baseRateMilliEur: 251,
  peakRateMilliEur: 270,
  offPeakRateMilliEur: 207,
  offPeakStart: "22:00",
  offPeakEnd: "06:00",
  vitalEntityIds: [],
  forgottenDeviceAlertEnabled: true,
  forgottenPowerThresholdWatts: 50,
  forgottenLockedMinutes: 30,
  forgottenAutoCutoff: false,
};

export interface EnergyRateInfo {
  rateEurPerKwh: number;
  periodLabel: "Base" | "Heures Creuses" | "Heures Pleines";
  isOffPeak: boolean;
}

export interface PowerSensorReading {
  entityId: string;
  name: string;
  watts: number;
}

export interface EnergySensorReading {
  entityId: string;
  name: string;
  kwh: number;
}

export interface EnergyOverview {
  powerReadings: PowerSensorReading[];
  energyReadings: EnergySensorReading[];
  totalWatts: number;
  totalKwh: number;
  rateInfo: EnergyRateInfo;
  costPerHourEur: number;
  projectedMonthlyEur: number;
  cumulativeCostEur: number;
}

export interface ForgottenDeviceAlert {
  sensorEntityId: string;
  sensorName: string;
  watts: number;
  lockedMinutes: number;
}

function parseHhMm(hhmm?: string | null): number | null {
  if (!hhmm || !/^\d{2}:\d{2}$/.test(hhmm)) return null;
  const [h, m] = hhmm.split(":").map(Number);
  if (h < 0 || h > 23 || m < 0 || m > 59) return null;
  return h * 60 + m;
}

export function resolveEnergyConfig(
  raw?: Partial<EnergyConfig> | null,
): EnergyConfig {
  const tariffMode = raw?.tariffMode === "hp_hc" ? "hp_hc" : "base";
  const clampRate = (v: unknown, fallback: number) =>
    typeof v === "number" && Number.isFinite(v) && v >= 0 && v <= 5000
      ? Math.round(v)
      : fallback;

  return {
    tariffMode,
    baseRateMilliEur: clampRate(
      raw?.baseRateMilliEur,
      DEFAULT_ENERGY_CONFIG.baseRateMilliEur,
    ),
    peakRateMilliEur: clampRate(
      raw?.peakRateMilliEur,
      DEFAULT_ENERGY_CONFIG.peakRateMilliEur,
    ),
    offPeakRateMilliEur: clampRate(
      raw?.offPeakRateMilliEur,
      DEFAULT_ENERGY_CONFIG.offPeakRateMilliEur,
    ),
    offPeakStart:
      parseHhMm(raw?.offPeakStart) !== null
        ? raw!.offPeakStart!
        : DEFAULT_ENERGY_CONFIG.offPeakStart,
    offPeakEnd:
      parseHhMm(raw?.offPeakEnd) !== null
        ? raw!.offPeakEnd!
        : DEFAULT_ENERGY_CONFIG.offPeakEnd,
    vitalEntityIds: Array.isArray(raw?.vitalEntityIds) ? raw.vitalEntityIds : [],
    forgottenDeviceAlertEnabled:
      typeof raw?.forgottenDeviceAlertEnabled === "boolean"
        ? raw.forgottenDeviceAlertEnabled
        : DEFAULT_ENERGY_CONFIG.forgottenDeviceAlertEnabled,
    forgottenPowerThresholdWatts:
      typeof raw?.forgottenPowerThresholdWatts === "number" &&
      raw.forgottenPowerThresholdWatts >= 5 &&
      raw.forgottenPowerThresholdWatts <= 5000
        ? Math.round(raw.forgottenPowerThresholdWatts)
        : DEFAULT_ENERGY_CONFIG.forgottenPowerThresholdWatts,
    forgottenLockedMinutes:
      typeof raw?.forgottenLockedMinutes === "number" &&
      raw.forgottenLockedMinutes >= 1 &&
      raw.forgottenLockedMinutes <= 480
        ? Math.round(raw.forgottenLockedMinutes)
        : DEFAULT_ENERGY_CONFIG.forgottenLockedMinutes,
    forgottenAutoCutoff: Boolean(raw?.forgottenAutoCutoff),
  };
}

export function isOffPeakNow(
  rawConfig: Partial<EnergyConfig> | null | undefined,
  now: Date = new Date(),
): boolean {
  const config = resolveEnergyConfig(rawConfig);
  if (config.tariffMode !== "hp_hc") {
    return false;
  }
  const start = parseHhMm(config.offPeakStart);
  const end = parseHhMm(config.offPeakEnd);
  if (start === null || end === null) return false;

  const current = now.getHours() * 60 + now.getMinutes();
  if (start <= end) {
    return current >= start && current < end;
  }
  // Plage à cheval sur minuit (ex. 22:00 → 06:00)
  return current >= start || current < end;
}

export function getCurrentRateEurPerKwh(
  rawConfig: Partial<EnergyConfig> | null | undefined,
  now: Date = new Date(),
): EnergyRateInfo {
  const config = resolveEnergyConfig(rawConfig);
  if (config.tariffMode === "base") {
    return {
      rateEurPerKwh: config.baseRateMilliEur / 1000,
      periodLabel: "Base",
      isOffPeak: false,
    };
  }
  const offPeak = isOffPeakNow(config, now);
  return {
    rateEurPerKwh:
      (offPeak ? config.offPeakRateMilliEur : config.peakRateMilliEur) / 1000,
    periodLabel: offPeak ? "Heures Creuses" : "Heures Pleines",
    isOffPeak: offPeak,
  };
}

export function computeEnergyOverview(
  entities: Record<string, HaEntity>,
  rawConfig: Partial<EnergyConfig> | null | undefined,
  now: Date = new Date(),
): EnergyOverview {
  const powerReadings: PowerSensorReading[] = [];
  const energyReadings: EnergySensorReading[] = [];

  for (const entity of Object.values(entities)) {
    if (getEntityDomain(entity.entity_id) !== "sensor") continue;
    if (isEntityUnavailable(entity)) continue;

    const numeric = Number(entity.state);
    if (!Number.isFinite(numeric) || numeric < 0) continue;

    const dc = entity.attributes.device_class;
    const unit = (entity.attributes.unit_of_measurement ?? "").trim();

    if (dc === "power" || unit === "W" || unit === "kW") {
      const watts = unit === "kW" ? numeric * 1000 : numeric;
      powerReadings.push({
        entityId: entity.entity_id,
        name: getEntityName(entity),
        watts: Math.round(watts * 10) / 10,
      });
    } else if (dc === "energy" || unit === "kWh" || unit === "Wh") {
      const kwh = unit === "Wh" ? numeric / 1000 : numeric;
      energyReadings.push({
        entityId: entity.entity_id,
        name: getEntityName(entity),
        kwh: Math.round(kwh * 1000) / 1000,
      });
    }
  }

  powerReadings.sort((a, b) => b.watts - a.watts);
  energyReadings.sort((a, b) => b.kwh - a.kwh);

  const totalWatts =
    Math.round(powerReadings.reduce((sum, r) => sum + r.watts, 0) * 10) / 10;
  const totalKwh =
    Math.round(energyReadings.reduce((sum, r) => sum + r.kwh, 0) * 1000) / 1000;

  const rateInfo = getCurrentRateEurPerKwh(rawConfig, now);
  const costPerHourEur = (totalWatts / 1000) * rateInfo.rateEurPerKwh;
  const projectedMonthlyEur = costPerHourEur * 24 * 30;
  const cumulativeCostEur = totalKwh * rateInfo.rateEurPerKwh;

  return {
    powerReadings,
    energyReadings,
    totalWatts,
    totalKwh,
    rateInfo,
    costPerHourEur,
    projectedMonthlyEur,
    cumulativeCostEur,
  };
}

export function detectForgottenDevices(
  entities: Record<string, HaEntity>,
  rawConfig: Partial<EnergyConfig> | null | undefined,
  lockedMinutes: number,
): ForgottenDeviceAlert[] {
  const config = resolveEnergyConfig(rawConfig);
  if (
    !config.forgottenDeviceAlertEnabled ||
    lockedMinutes < config.forgottenLockedMinutes
  ) {
    return [];
  }

  const vitalSet = new Set(config.vitalEntityIds);
  const overview = computeEnergyOverview(entities, config);
  const alerts: ForgottenDeviceAlert[] = [];

  for (const reading of overview.powerReadings) {
    if (vitalSet.has(reading.entityId)) continue;
    if (reading.watts >= config.forgottenPowerThresholdWatts) {
      alerts.push({
        sensorEntityId: reading.entityId,
        sensorName: reading.name,
        watts: reading.watts,
        lockedMinutes: Math.floor(lockedMinutes),
      });
    }
  }

  return alerts;
}
