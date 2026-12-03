import { describe, expect, it } from "vitest";
import {
  applyMockHaService,
  createMockHomeAssistantDataset,
} from "../mockHomeAssistant";

describe("mockHomeAssistant", () => {
  it("builds a complete sandbox dataset with Govee, Yeelight, Meross and SwitchBot devices", () => {
    const dataset = createMockHomeAssistantDataset(new Date("2026-12-03T18:00:00Z"));

    expect(dataset.entities["light.govee_ruban_bureau"]).toBeDefined();
    expect(dataset.entities["light.yeelight_plafonnier_salon"]).toBeDefined();
    expect(dataset.entities["switch.meross_prise_ecran"]).toBeDefined();
    expect(dataset.entities["sensor.switchbot_temperature_bureau"]).toBeDefined();
    expect(Object.keys(dataset.areas)).toHaveLength(3);
    expect(Number(dataset.entities["sensor.meross_puissance_bureau"].state)).toBeGreaterThan(100);
  });

  it("updates light attributes and recalculates Meross power sensors on service calls", () => {
    const dataset = createMockHomeAssistantDataset();
    const initialWatts = Number(
      dataset.entities["sensor.meross_puissance_bureau"].state,
    );

    const afterPlugOff = applyMockHaService(
      dataset.entities,
      "switch",
      "turn_off",
      { entity_id: "switch.meross_prise_ecran" },
    );
    expect(afterPlugOff["switch.meross_prise_ecran"].state).toBe("off");
    expect(
      Number(afterPlugOff["sensor.meross_puissance_bureau"].state),
    ).toBeLessThan(initialWatts);

    const afterLightColor = applyMockHaService(
      afterPlugOff,
      "light",
      "turn_on",
      {
        entity_id: "light.govee_ruban_bureau",
        brightness: 255,
        rgb_color: [255, 0, 128],
      },
    );
    expect(afterLightColor["light.govee_ruban_bureau"].attributes.brightness).toBe(255);
    expect(afterLightColor["light.govee_ruban_bureau"].attributes.rgb_color).toEqual([
      255, 0, 128,
    ]);

    const afterToggle = applyMockHaService(
      afterLightColor,
      "switch",
      "toggle",
      { entity_id: "switch.meross_prise_cafetiere" },
    );
    expect(afterToggle["switch.meross_prise_cafetiere"].state).toBe("on");
    expect(
      Number(afterToggle["sensor.meross_puissance_salon"].state),
    ).toBeGreaterThan(900);

    const afterMedia = applyMockHaService(
      afterToggle,
      "media_player",
      "media_play_pause",
      { entity_id: "media_player.enceinte_bureau" },
    );
    expect(afterMedia["media_player.enceinte_bureau"].state).toBe("playing");

    const afterVol = applyMockHaService(
      afterMedia,
      "media_player",
      "volume_set",
      { entity_id: "media_player.enceinte_bureau", volume_level: 0.7 },
    );
    expect(afterVol["media_player.enceinte_bureau"].attributes.volume_level).toBe(0.7);
  });
});
