import { describe, expect, it } from "vitest";
import type { PaletteSnapshot } from "../../services/paletteService";
import {
  buildPaletteResults,
  fuzzyScore,
  parseQuickCommand,
} from "../paletteParser";

describe("paletteParser", () => {
  it("classe correctement les scores fuzzy", () => {
    expect(fuzzyScore("bureau", "Bureau")).toBeGreaterThan(
      fuzzyScore("bureau", "Lampe du bureau"),
    );
    expect(fuzzyScore("br", "Bureau")).toBeGreaterThan(0);
    expect(fuzzyScore("xyz", "Bureau")).toBe(0);
  });

  it("parse les commandes rapides de luminosité, température, couleur et état", () => {
    const dim = parseQuickCommand("bureau 35");
    expect(dim.searchTerm).toBe("bureau");
    expect(dim.modifier?.state).toBe("on");
    expect(dim.modifier?.brightness).toBe(89);

    const warm = parseQuickCommand("bureau chaud");
    expect(warm.searchTerm).toBe("bureau");
    expect(warm.modifier?.colorTempKelvin).toBe(2700);

    const kelvin = parseQuickCommand("bureau 4500k");
    expect(kelvin.modifier?.colorTempKelvin).toBe(4500);

    const red = parseQuickCommand("bandeau rouge");
    expect(red.modifier?.rgbColor).toEqual([255, 32, 32]);

    const off = parseQuickCommand("prise imp off");
    expect(off.searchTerm).toBe("prise imp");
    expect(off.modifier?.state).toBe("off");
  });

  it("remonte groupes, appareils et capteurs temp dans buildPaletteResults", () => {
    const snapshot: PaletteSnapshot = {
      haStatus: "connected",
      groups: [
        {
          id: "grp-bureau",
          name: "Bureau",
          entityIds: ["light.bureau_govee"],
        },
      ],
      scenes: [
        {
          id: "scene-nuit",
          name: "Nuit",
          actions: [{ entityId: "light.bureau_govee", state: "off" }],
        },
      ],
      entities: {
        "light.bureau_govee": {
          entity_id: "light.bureau_govee",
          state: "on",
          attributes: { friendly_name: "Lampe Bureau", brightness: 200 },
          last_changed: "",
          last_updated: "",
        },
        "sensor.salon_temperature": {
          entity_id: "sensor.salon_temperature",
          state: "21.5",
          attributes: {
            friendly_name: "Température Salon",
            device_class: "temperature",
            unit_of_measurement: "°C",
          },
          last_changed: "",
          last_updated: "",
        },
      },
    };

    const dimResults = buildPaletteResults("bureau 35", snapshot);
    expect(dimResults[0]?.id).toBe("group:grp-bureau");
    expect(dimResults[0]?.payload?.kind).toBe("group_set");
    expect(dimResults[0]?.payload?.brightness).toBe(89);

    const tempResults = buildPaletteResults("temp", snapshot);
    expect(
      tempResults.some(
        (r) =>
          r.id === "sensor:sensor.salon_temperature" &&
          r.statusText === "21.5 °C",
      ),
    ).toBe(true);
  });
});
