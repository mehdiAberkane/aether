import { describe, expect, it } from "vitest";
import {
  DEFAULT_APPEARANCE,
  applyAppearanceToDocument,
  resolveAppearance,
} from "../appearance";

describe("appearance utils", () => {
  it("resolves defaults and falls back when values are invalid or out of range", () => {
    expect(resolveAppearance(undefined)).toEqual(DEFAULT_APPEARANCE);

    const resolved = resolveAppearance({
      accentColor: "#ff00aa",
      backgroundColor: "invalid-color",
      fontFamily: "inter",
      zoomPercent: 250,
      wallpaperDarkness: -20,
    });

    expect(resolved.accentColor).toBe("#ff00aa");
    expect(resolved.backgroundColor).toBe(DEFAULT_APPEARANCE.backgroundColor);
    expect(resolved.fontFamily).toBe("inter");
    expect(resolved.zoomPercent).toBe(DEFAULT_APPEARANCE.zoomPercent);
    expect(resolved.wallpaperDarkness).toBe(DEFAULT_APPEARANCE.wallpaperDarkness);
  });

  it("applies CSS custom properties and zoom to documentElement", () => {
    applyAppearanceToDocument({
      ...DEFAULT_APPEARANCE,
      accentColor: "#22c55e",
      zoomPercent: 110,
    });

    expect(
      document.documentElement.style.getPropertyValue("--aether-accent"),
    ).toBe("#22c55e");
    expect(document.documentElement.style.getPropertyValue("zoom")).toBe("110%");
  });
});
