import { describe, expect, it } from "vitest";
import { isSystemEntity } from "../haEntities";

describe("haEntities - isSystemEntity", () => {
  it("détecte les domaines système internes de Home Assistant", () => {
    expect(isSystemEntity("sun.sun")).toBe(true);
    expect(isSystemEntity("zone.home")).toBe(true);
    expect(isSystemEntity("person.mehdi")).toBe(true);
    expect(isSystemEntity("weather.maison")).toBe(true);
    expect(isSystemEntity("update.home_assistant_core_update")).toBe(true);
    expect(isSystemEntity("automation.matin")).toBe(true);
    expect(isSystemEntity("device_tracker.iphone")).toBe(true);
  });

  it("laisse passer les vrais appareils domotiques", () => {
    expect(isSystemEntity("light.bureau_govee")).toBe(false);
    expect(isSystemEntity("switch.prise_meross")).toBe(false);
    expect(isSystemEntity("sensor.salon_temperature")).toBe(false);
    expect(isSystemEntity("media_player.tv_salon")).toBe(false);
    expect(isSystemEntity("climate.thermostat")).toBe(false);
  });
});
