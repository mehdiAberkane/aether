import type { AppearanceFontId, AppearancePreferences } from "../types/config";

export const DEFAULT_APPEARANCE: AppearancePreferences = {
  accentColor: "#38bdf8",
  surfaceColor: "#0f1624",
  backgroundColor: "#090d16",
  fontFamily: "segoe",
  zoomPercent: 100,
  wallpaperDarkness: 65,
};

export const ACCENT_PRESETS: Array<{ label: string; color: string }> = [
  { label: "Cyan Aether", color: "#38bdf8" },
  { label: "Violet Néon", color: "#a855f7" },
  { label: "Émeraude", color: "#10b981" },
  { label: "Ambre", color: "#f59e0b" },
  { label: "Corail", color: "#f43f5e" },
  { label: "Indigo", color: "#6366f1" },
];

export const SURFACE_THEME_PRESETS: Array<{
  id: string;
  label: string;
  backgroundColor: string;
  surfaceColor: string;
}> = [
  {
    id: "aether-night",
    label: "Nuit Aether",
    backgroundColor: "#090d16",
    surfaceColor: "#0f1624",
  },
  {
    id: "obsidian",
    label: "Obsidienne",
    backgroundColor: "#09090b",
    surfaceColor: "#141418",
  },
  {
    id: "deep-indigo",
    label: "Indigo profond",
    backgroundColor: "#0c0a1d",
    surfaceColor: "#161332",
  },
  {
    id: "forest-dark",
    label: "Forêt sombre",
    backgroundColor: "#07120e",
    surfaceColor: "#0e2019",
  },
  {
    id: "warm-slate",
    label: "Ardoise chaude",
    backgroundColor: "#12100e",
    surfaceColor: "#1c1917",
  },
];

export const FONT_OPTIONS: Array<{
  id: AppearanceFontId;
  label: string;
  sample: string;
  cssStack: string;
}> = [
  {
    id: "segoe",
    label: "Segoe UI (Windows)",
    sample: "Natif Windows 11, équilibré",
    cssStack:
      '"Segoe UI Variable", "Segoe UI", Inter, system-ui, -apple-system, sans-serif',
  },
  {
    id: "inter",
    label: "Inter / Moderne",
    sample: "Géométrique, haute lisibilité",
    cssStack: 'Inter, "Segoe UI Variable", system-ui, sans-serif',
  },
  {
    id: "system",
    label: "Système UI",
    sample: "Police par défaut du système",
    cssStack: 'system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif',
  },
  {
    id: "rounded",
    label: "Arrondie douce",
    sample: "Style doux et convivial",
    cssStack:
      '"Trebuchet MS", "Segoe UI Variable", ui-rounded, system-ui, sans-serif',
  },
  {
    id: "mono",
    label: "Consolas / Monospace",
    sample: "Style technique & terminal",
    cssStack:
      '"Cascadia Code", Consolas, "JetBrains Mono", ui-monospace, monospace',
  },
];

function parseHexRgb(hex: string): [number, number, number] | null {
  if (!/^#[0-9a-fA-F]{6}$/.test(hex)) return null;
  return [
    parseInt(hex.slice(1, 3), 16),
    parseInt(hex.slice(3, 5), 16),
    parseInt(hex.slice(5, 7), 16),
  ];
}

function toHex([r, g, b]: [number, number, number]): string {
  const clamp = (n: number) => Math.max(0, Math.min(255, Math.round(n)));
  return (
    "#" +
    [clamp(r), clamp(g), clamp(b)]
      .map((v) => v.toString(16).padStart(2, "0"))
      .join("")
  );
}

function mixHex(hexA: string, hexB: string, ratioB: number): string {
  const a = parseHexRgb(hexA);
  const b = parseHexRgb(hexB);
  if (!a || !b) return hexA;
  return toHex([
    a[0] * (1 - ratioB) + b[0] * ratioB,
    a[1] * (1 - ratioB) + b[1] * ratioB,
    a[2] * (1 - ratioB) + b[2] * ratioB,
  ]);
}

export function resolveAppearance(
  raw?: Partial<AppearancePreferences> | null,
): AppearancePreferences {
  return {
    accentColor:
      raw?.accentColor && /^#[0-9a-fA-F]{6}$/.test(raw.accentColor)
        ? raw.accentColor
        : DEFAULT_APPEARANCE.accentColor,
    surfaceColor:
      raw?.surfaceColor && /^#[0-9a-fA-F]{6}$/.test(raw.surfaceColor)
        ? raw.surfaceColor
        : DEFAULT_APPEARANCE.surfaceColor,
    backgroundColor:
      raw?.backgroundColor && /^#[0-9a-fA-F]{6}$/.test(raw.backgroundColor)
        ? raw.backgroundColor
        : DEFAULT_APPEARANCE.backgroundColor,
    fontFamily: FONT_OPTIONS.some((f) => f.id === raw?.fontFamily)
      ? (raw!.fontFamily as AppearanceFontId)
      : DEFAULT_APPEARANCE.fontFamily,
    zoomPercent:
      typeof raw?.zoomPercent === "number" &&
      raw.zoomPercent >= 80 &&
      raw.zoomPercent <= 130
        ? Math.round(raw.zoomPercent)
        : DEFAULT_APPEARANCE.zoomPercent,
    wallpaperDarkness:
      typeof raw?.wallpaperDarkness === "number" &&
      raw.wallpaperDarkness >= 0 &&
      raw.wallpaperDarkness <= 100
        ? Math.round(raw.wallpaperDarkness)
        : DEFAULT_APPEARANCE.wallpaperDarkness,
  };
}

/**
 * Applique instantanément les variables CSS, la police et le zoom sur `:root`.
 */
export function applyAppearanceToDocument(
  appearance: AppearancePreferences,
): void {
  if (typeof document === "undefined") return;
  const root = document.documentElement;
  const resolved = resolveAppearance(appearance);

  const accent300 = mixHex(resolved.accentColor, "#ffffff", 0.35);
  const accent400 = mixHex(resolved.accentColor, "#ffffff", 0.12);
  const accent500 = resolved.accentColor;
  const accent600 = mixHex(resolved.accentColor, "#000000", 0.18);

  const surfaceElevated = mixHex(resolved.surfaceColor, "#ffffff", 0.06);
  const surfaceDeep = mixHex(resolved.backgroundColor, "#000000", 0.2);

  root.style.setProperty("--aether-accent", accent500);
  root.style.setProperty("--aether-accent-hover", accent300);
  root.style.setProperty("--color-canvas", resolved.backgroundColor);
  root.style.setProperty("--color-surface", resolved.surfaceColor);
  root.style.setProperty("--color-surface-elevated", surfaceElevated);

  // Remappage dynamique des tokens Tailwind v4 pour que boutons, badges, focus et cartes suivent le thème.
  root.style.setProperty("--color-sky-300", accent300);
  root.style.setProperty("--color-sky-400", accent400);
  root.style.setProperty("--color-sky-500", accent500);
  root.style.setProperty("--color-sky-600", accent600);
  root.style.setProperty("--color-slate-900", resolved.surfaceColor);
  root.style.setProperty("--color-slate-950", surfaceDeep);

  const fontOption =
    FONT_OPTIONS.find((f) => f.id === resolved.fontFamily) ?? FONT_OPTIONS[0];
  root.style.setProperty("--font-sans", fontOption.cssStack);

  // Zoom global Chromium/WebView2 (80% à 130%).
  root.style.setProperty("zoom", `${resolved.zoomPercent}%`);
}
