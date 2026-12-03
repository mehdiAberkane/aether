import { describe, expect, it } from "vitest";
import {
  normalizeAcceleratorForCompare,
  splitAcceleratorKeys,
} from "../shortcutKeys";

describe("shortcutKeys", () => {
  it("normalise les raccourcis indépendamment de l'ordre des modificateurs et de la casse", () => {
    expect(normalizeAcceleratorForCompare("Ctrl+Alt+L")).toBe(
      normalizeAcceleratorForCompare("Alt+Control+l"),
    );
    expect(normalizeAcceleratorForCompare("Ctrl+Shift+1")).not.toBe(
      normalizeAcceleratorForCompare("Ctrl+Alt+1"),
    );
  });

  it("découpe proprement les touches d'une combinaison", () => {
    expect(splitAcceleratorKeys("Ctrl+Alt+L")).toEqual(["Ctrl", "Alt", "L"]);
    expect(splitAcceleratorKeys("  Shift + F9 ")).toEqual(["Shift", "F9"]);
  });
});
