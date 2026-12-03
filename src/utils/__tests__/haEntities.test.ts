import { describe, expect, it } from "vitest";
import type { HaEntity } from "../../types/ha";
import {
  SYSTEM_ENTITY_DOMAINS,
  brightnessToPercent,
  formatEntityState,
  getEntityCategory,
  getEntityDomain,
  getEntityName,
  hexToRgb,
  isEntityActive,
  isEntityToggleable,
  isEntityUnavailable,
  isSystemEntity,
  percentToBrightness,
  rgbToHex,
} from "../haEntities";

function makeEntity(
  entityId: string,
  state: string,
  attributes: HaEntity["attributes"] = {},
): HaEntity {
  return {
    entity_id: entityId,
    state,
    attributes,
    last_changed: "2026-12-03T12:00:00Z",
    last_updated: "2026-12-03T12:00:00Z",
  };
}

describe("haEntities", () => {
  it("identifies Home Assistant internal system domains", () => {
    for (const domain of SYSTEM_ENTITY_DOMAINS) {
      expect(isSystemEntity(`${domain}.example`)).toBe(true);
    }
    expect(isSystemEntity("sun.sun")).toBe(true);
    expect(isSystemEntity("zone.home")).toBe(true);
    expect(isSystemEntity("person.mehdi")).toBe(true);
  });

  it("keeps real user device domains visible", () => {
    expect(isSystemEntity("light.bureau")).toBe(false);
    expect(isSystemEntity("switch.prise_ecran")).toBe(false);
    expect(isSystemEntity("sensor.temperature_salon")).toBe(false);
    expect(isSystemEntity("media_player.spotify")).toBe(false);
    expect(isSystemEntity("climate.salon")).toBe(false);
  });

  it("extracts domains, categories, names and states accurately", () => {
    expect(getEntityDomain("light.desk_led")).toBe("light");
    expect(getEntityCategory("light.desk_led")).toBe("lights");
    expect(getEntityCategory("switch.plug")).toBe("switches");
    expect(getEntityCategory("sensor.temp")).toBe("sensors");
    expect(getEntityCategory("media_player.tv")).toBe("media");
    expect(getEntityCategory("climate.ac")).toBe("climate");
    expect(getEntityCategory("cover.blinds")).toBe("switches");
    expect(getEntityCategory("vacuum.robot")).toBe("other");

    const lamp = makeEntity("light.desk_led", "on", {
      friendly_name: "Lampe bureau",
      brightness: 128,
    });
    expect(getEntityName(lamp)).toBe("Lampe bureau");
    expect(isEntityActive(lamp)).toBe(true);
    expect(isEntityToggleable(lamp)).toBe(true);
    expect(isEntityUnavailable(lamp)).toBe(false);
    expect(formatEntityState(lamp)).toContain("50 %");

    const unavail = makeEntity("sensor.offline", "unavailable");
    expect(isEntityUnavailable(unavail)).toBe(true);
    expect(isEntityToggleable(unavail)).toBe(false);
  });

  it("converts brightness percentages and RGB/Hex colors cleanly", () => {
    expect(brightnessToPercent(255)).toBe(100);
    expect(brightnessToPercent(0)).toBe(1);
    expect(percentToBrightness(100)).toBe(255);
    expect(percentToBrightness(50)).toBe(128);

    expect(rgbToHex([56, 189, 248])).toBe("#38bdf8");
    expect(hexToRgb("#38bdf8")).toEqual([56, 189, 248]);
    expect(hexToRgb("not-a-hex")).toEqual([56, 189, 248]);
  });
});
