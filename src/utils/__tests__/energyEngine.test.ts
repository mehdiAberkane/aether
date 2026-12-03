import { describe, expect, it } from "vitest";
import type { HaEntity } from "../../types/ha";
import {
  DEFAULT_ENERGY_CONFIG,
  computeEnergyOverview,
  detectForgottenDevices,
  getCurrentRateEurPerKwh,
  isOffPeakNow,
  resolveEnergyConfig,
} from "../energyEngine";

function makeSensor(
  entity_id: string,
  state: string,
  device_class: string,
  unit_of_measurement: string,
): HaEntity {
  return {
    entity_id,
    state,
    attributes: {
      friendly_name: entity_id,
      device_class,
      unit_of_measurement,
    },
    last_changed: "2026-12-03T12:00:00Z",
    last_updated: "2026-12-03T12:00:00Z",
  };
}

describe("energyEngine", () => {
  it("computes Base and HP/HC rates including overnight off-peak windows", () => {
    const baseRate = getCurrentRateEurPerKwh(DEFAULT_ENERGY_CONFIG);
    expect(baseRate.periodLabel).toBe("Base");
    expect(baseRate.rateEurPerKwh).toBeCloseTo(0.251, 3);

    const hphc = {
      ...DEFAULT_ENERGY_CONFIG,
      tariffMode: "hp_hc" as const,
      offPeakStart: "22:00",
      offPeakEnd: "06:00",
      peakRateMilliEur: 270,
      offPeakRateMilliEur: 207,
    };

    expect(isOffPeakNow(hphc, new Date("2026-12-03T23:30:00"))).toBe(true);
    expect(isOffPeakNow(hphc, new Date("2026-12-03T03:00:00"))).toBe(true);
    expect(isOffPeakNow(hphc, new Date("2026-12-03T14:00:00"))).toBe(false);

    const nightRate = getCurrentRateEurPerKwh(
      hphc,
      new Date("2026-12-03T23:30:00"),
    );
    expect(nightRate.periodLabel).toBe("Heures Creuses");
    expect(nightRate.rateEurPerKwh).toBeCloseTo(0.207, 3);
  });

  it("aggregates W/kW power and Wh/kWh energy sensors with cost projections", () => {
    const entities: Record<string, HaEntity> = {
      "sensor.prise_pc": makeSensor("sensor.prise_pc", "200", "power", "W"),
      "sensor.radiateur": makeSensor("sensor.radiateur", "1.0", "power", "kW"),
      "sensor.cumul_jour": makeSensor("sensor.cumul_jour", "4.5", "energy", "kWh"),
      "sensor.cumul_veille": makeSensor("sensor.cumul_veille", "500", "energy", "Wh"),
    };

    const overview = computeEnergyOverview(entities, DEFAULT_ENERGY_CONFIG);
    expect(overview.totalWatts).toBe(1200);
    expect(overview.totalKwh).toBe(5);
    expect(overview.costPerHourEur).toBeCloseTo(1.2 * 0.251, 4);
    expect(overview.cumulativeCostEur).toBeCloseTo(5 * 0.251, 4);
  });

  it("detects forgotten high-power devices after lock threshold and ignores vital sensors", () => {
    const entities: Record<string, HaEntity> = {
      "sensor.fer_souder": makeSensor("sensor.fer_souder", "85", "power", "W"),
      "sensor.nas_power": makeSensor("sensor.nas_power", "90", "power", "W"),
    };
    const cfg = resolveEnergyConfig({
      forgottenDeviceAlertEnabled: true,
      forgottenPowerThresholdWatts: 50,
      forgottenLockedMinutes: 30,
      vitalEntityIds: ["sensor.nas_power"],
    });

    expect(detectForgottenDevices(entities, cfg, 15)).toHaveLength(0);
    const alerts = detectForgottenDevices(entities, cfg, 35);
    expect(alerts).toHaveLength(1);
    expect(alerts[0].sensorEntityId).toBe("sensor.fer_souder");
  });
});
