import { describe, expect, it } from "vitest";
import type { HaEntity } from "../../types/ha";
import {
  DEFAULT_CIRCADIAN_CONFIG,
  clampKelvinForEntity,
  computeCircadianTarget,
  isLightSignificantlyDifferent,
  kelvinToPreviewHex,
  resolveCircadianConfig,
} from "../circadianEngine";

function makeSun(elevation: number): HaEntity {
  return {
    entity_id: "sun.sun",
    state: elevation >= 0 ? "above_horizon" : "below_horizon",
    attributes: { elevation },
    last_changed: "2026-12-03T12:00:00Z",
    last_updated: "2026-12-03T12:00:00Z",
  };
}

describe("circadianEngine", () => {
  it("computes warm night and cool midday targets from sun.sun elevation", () => {
    const night = computeCircadianTarget(
      DEFAULT_CIRCADIAN_CONFIG,
      makeSun(-12),
      new Date("2026-12-03T23:00:00"),
    );
    expect(night.source).toBe("sun_elevation");
    expect(night.colorTempKelvin).toBe(DEFAULT_CIRCADIAN_CONFIG.minKelvin);
    expect(night.brightnessPercent).toBe(
      DEFAULT_CIRCADIAN_CONFIG.minBrightnessPercent,
    );

    const noon = computeCircadianTarget(
      DEFAULT_CIRCADIAN_CONFIG,
      makeSun(50),
      new Date("2026-12-03T13:00:00"),
    );
    expect(noon.colorTempKelvin).toBe(DEFAULT_CIRCADIAN_CONFIG.maxKelvin);
    expect(noon.brightnessPercent).toBe(
      DEFAULT_CIRCADIAN_CONFIG.maxBrightnessPercent,
    );
  });

  it("falls back to local clock curve when sun.sun elevation is unavailable", () => {
    const midnight = computeCircadianTarget(
      DEFAULT_CIRCADIAN_CONFIG,
      null,
      new Date("2026-12-03T01:00:00"),
    );
    expect(midnight.source).toBe("clock_fallback");
    expect(midnight.solarFactor).toBe(0);

    const midday = computeCircadianTarget(
      DEFAULT_CIRCADIAN_CONFIG,
      null,
      new Date("2026-12-03T14:00:00"),
    );
    expect(midday.solarFactor).toBeGreaterThan(0.9);
  });

  it("clamps Kelvin to lamp hardware bounds and detects significant differences", () => {
    const lamp: HaEntity = {
      entity_id: "light.yeelight_chevet",
      state: "on",
      attributes: {
        min_color_temp_kelvin: 2700,
        max_color_temp_kelvin: 5000,
        color_temp_kelvin: 3400,
        brightness: 180,
      },
      last_changed: "2026-12-03T12:00:00Z",
      last_updated: "2026-12-03T12:00:00Z",
    };

    expect(clampKelvinForEntity(2200, lamp)).toBe(2700);
    expect(clampKelvinForEntity(6000, lamp)).toBe(5000);
    expect(isLightSignificantlyDifferent(lamp, 3450, 182)).toBe(false);
    expect(isLightSignificantlyDifferent(lamp, 2700, 180)).toBe(true);

    expect(kelvinToPreviewHex(2500)).toBe("#ffb454");
    expect(kelvinToPreviewHex(5200)).toBe("#d8ecff");
    expect(resolveCircadianConfig({ minKelvin: 9999 }).minKelvin).toBe(
      DEFAULT_CIRCADIAN_CONFIG.minKelvin,
    );
  });
});
