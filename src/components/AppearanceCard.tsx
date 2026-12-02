import {
  Image as ImageIcon,
  Palette,
  RotateCcw,
  Trash2,
  Type,
  ZoomIn,
} from "lucide-react";
import { useAppStore } from "../stores/appStore";
import {
  ACCENT_PRESETS,
  FONT_OPTIONS,
  SURFACE_THEME_PRESETS,
  resolveAppearance,
} from "../utils/appearance";
import { Button } from "./ui/Button";
import { Card } from "./ui/Card";
import { Slider } from "./ui/Slider";

export function AppearanceCard() {
  const {
    portableConfig,
    wallpaperDataUrl,
    updateAppearance,
    pickWallpaper,
    removeWallpaper,
    resetAppearance,
  } = useAppStore();

  const appearance = resolveAppearance(portableConfig.appearance);

  return (
    <Card
      title="Apparence & Thème"
      subtitle="Personnalisez les couleurs, la police, le zoom global et le fond d'écran assombri d'Aether en temps réel."
      action={
        <Button
          variant="ghost"
          size="sm"
          leftIcon={<RotateCcw className="h-3.5 w-3.5" />}
          onClick={() => void resetAppearance()}
        >
          Réinitialiser par défaut
        </Button>
      }
    >
      <div className="space-y-6">
        {/* Couleurs */}
        <div className="space-y-4">
          <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wide text-slate-400">
            <Palette className="h-3.5 w-3.5 text-sky-400" />
            Couleurs
          </div>

          {/* Couleur d'accentuation */}
          <div className="rounded-xl border border-slate-800 bg-slate-950/50 p-3.5">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <p className="text-xs font-medium text-slate-200">
                  Couleur d&apos;accentuation
                </p>
                <p className="text-[11px] text-slate-400">
                  Boutons principaux, sliders, badges actifs et surbrillances.
                </p>
              </div>
              <label className="flex cursor-pointer items-center gap-2 rounded-lg border border-slate-700 bg-slate-900 px-2.5 py-1.5 text-xs text-slate-200">
                <input
                  type="color"
                  value={appearance.accentColor}
                  onChange={(e) =>
                    updateAppearance({ accentColor: e.target.value })
                  }
                  aria-label="Sélecteur de couleur d'accentuation"
                  className="h-5 w-6 cursor-pointer rounded border-0 bg-transparent p-0"
                />
                <span className="font-mono text-[11px] uppercase">
                  {appearance.accentColor}
                </span>
              </label>
            </div>

            <div className="mt-3 flex flex-wrap gap-2">
              {ACCENT_PRESETS.map((preset) => {
                const active =
                  appearance.accentColor.toLowerCase() ===
                  preset.color.toLowerCase();
                return (
                  <button
                    key={preset.label}
                    type="button"
                    onClick={() =>
                      updateAppearance({ accentColor: preset.color })
                    }
                    className={`flex cursor-pointer items-center gap-2 rounded-lg border px-2.5 py-1.5 text-xs transition ${
                      active
                        ? "border-sky-400 bg-sky-500/15 text-slate-100"
                        : "border-slate-800 bg-slate-900/70 text-slate-300 hover:border-slate-700"
                    }`}
                  >
                    <span
                      className="h-3 w-3 rounded-full border border-white/20"
                      style={{ backgroundColor: preset.color }}
                    />
                    {preset.label}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Teintes de surface et de fond */}
          <div className="rounded-xl border border-slate-800 bg-slate-950/50 p-3.5">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <p className="text-xs font-medium text-slate-200">
                  Teintes de fond &amp; cartes
                </p>
                <p className="text-[11px] text-slate-400">
                  Choisissez une ambiance sombre prédéfinie ou affinez vos propres teintes.
                </p>
              </div>
              <div className="flex items-center gap-2">
                <label className="flex cursor-pointer items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-900 px-2 py-1 text-[11px] text-slate-300">
                  <span>Fond</span>
                  <input
                    type="color"
                    value={appearance.backgroundColor}
                    onChange={(e) =>
                      updateAppearance({ backgroundColor: e.target.value })
                    }
                    aria-label="Couleur de fond"
                    className="h-4 w-5 cursor-pointer rounded border-0 bg-transparent p-0"
                  />
                </label>
                <label className="flex cursor-pointer items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-900 px-2 py-1 text-[11px] text-slate-300">
                  <span>Cartes</span>
                  <input
                    type="color"
                    value={appearance.surfaceColor}
                    onChange={(e) =>
                      updateAppearance({ surfaceColor: e.target.value })
                    }
                    aria-label="Couleur des cartes"
                    className="h-4 w-5 cursor-pointer rounded border-0 bg-transparent p-0"
                  />
                </label>
              </div>
            </div>

            <div className="mt-3 flex flex-wrap gap-2">
              {SURFACE_THEME_PRESETS.map((theme) => {
                const active =
                  appearance.backgroundColor.toLowerCase() ===
                    theme.backgroundColor.toLowerCase() &&
                  appearance.surfaceColor.toLowerCase() ===
                    theme.surfaceColor.toLowerCase();
                return (
                  <button
                    key={theme.id}
                    type="button"
                    onClick={() =>
                      updateAppearance({
                        backgroundColor: theme.backgroundColor,
                        surfaceColor: theme.surfaceColor,
                      })
                    }
                    className={`flex cursor-pointer items-center gap-2 rounded-lg border px-2.5 py-1.5 text-xs transition ${
                      active
                        ? "border-sky-400 bg-sky-500/15 text-slate-100"
                        : "border-slate-800 bg-slate-900/70 text-slate-300 hover:border-slate-700"
                    }`}
                  >
                    <span className="flex overflow-hidden rounded-full border border-white/20">
                      <span
                        className="h-3 w-2"
                        style={{ backgroundColor: theme.backgroundColor }}
                      />
                      <span
                        className="h-3 w-2"
                        style={{ backgroundColor: theme.surfaceColor }}
                      />
                    </span>
                    {theme.label}
                  </button>
                );
              })}
            </div>
          </div>
        </div>

        {/* Police de caractères */}
        <div className="space-y-3">
          <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wide text-slate-400">
            <Type className="h-3.5 w-3.5 text-sky-400" />
            Police de caractères
          </div>
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-3">
            {FONT_OPTIONS.map((font) => {
              const active = appearance.fontFamily === font.id;
              return (
                <button
                  key={font.id}
                  type="button"
                  onClick={() => updateAppearance({ fontFamily: font.id })}
                  style={{ fontFamily: font.cssStack }}
                  className={`cursor-pointer rounded-xl border p-3 text-left transition ${
                    active
                      ? "border-sky-400 bg-sky-500/12 text-slate-100"
                      : "border-slate-800 bg-slate-950/50 text-slate-300 hover:border-slate-700"
                  }`}
                >
                  <p className="text-xs font-semibold">{font.label}</p>
                  <p className="mt-0.5 text-[11px] text-slate-400">
                    {font.sample}
                  </p>
                </button>
              );
            })}
          </div>
        </div>

        {/* Zoom global */}
        <div className="space-y-3">
          <div className="flex items-center justify-between gap-2">
            <span className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wide text-slate-400">
              <ZoomIn className="h-3.5 w-3.5 text-sky-400" />
              Zoom de l&apos;interface
            </span>
            {appearance.zoomPercent !== 100 && (
              <Button
                variant="ghost"
                size="sm"
                onClick={() => updateAppearance({ zoomPercent: 100 })}
              >
                Revenir à 100 %
              </Button>
            )}
          </div>
          <div className="rounded-xl border border-slate-800 bg-slate-950/50 p-3.5">
            <Slider
              label="Échelle globale (80 % à 130 %)"
              value={appearance.zoomPercent}
              min={80}
              max={130}
              step={5}
              unit=" %"
              onChange={(val) => updateAppearance({ zoomPercent: val })}
            />
          </div>
        </div>

        {/* Image de fond personnalisée & noirceur */}
        <div className="space-y-3">
          <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wide text-slate-400">
            <ImageIcon className="h-3.5 w-3.5 text-sky-400" />
            Fond d&apos;écran personnalisé &amp; noirceur
          </div>

          <div className="rounded-xl border border-slate-800 bg-slate-950/50 p-4">
            <div className="flex flex-wrap items-center justify-between gap-4">
              <div className="flex items-center gap-3.5">
                <div className="relative h-16 w-28 shrink-0 overflow-hidden rounded-lg border border-slate-700 bg-slate-900">
                  {wallpaperDataUrl ? (
                    <>
                      <img
                        src={wallpaperDataUrl}
                        alt="Aperçu du fond d'écran"
                        className="h-full w-full object-cover"
                      />
                      <div
                        className="absolute inset-0 bg-black"
                        style={{ opacity: appearance.wallpaperDarkness / 100 }}
                      />
                      <span className="absolute inset-0 flex items-center justify-center text-[10px] font-semibold text-white drop-shadow">
                        Aa 123
                      </span>
                    </>
                  ) : (
                    <div className="flex h-full w-full items-center justify-center text-slate-600">
                      <ImageIcon className="h-5 w-5" />
                    </div>
                  )}
                </div>

                <div>
                  <p className="text-xs font-medium text-slate-200">
                    {wallpaperDataUrl
                      ? "Image de fond personnalisée active"
                      : "Aucune image de fond définie"}
                  </p>
                  <p className="mt-0.5 text-[11px] text-slate-400">
                    Formats PNG, JPG ou WebP (10 Mo max), copiée dans AppData.
                  </p>
                </div>
              </div>

              <div className="flex items-center gap-2">
                <Button
                  variant="secondary"
                  size="sm"
                  leftIcon={<ImageIcon className="h-3.5 w-3.5" />}
                  onClick={() => void pickWallpaper()}
                >
                  {wallpaperDataUrl ? "Changer l'image" : "Choisir une image"}
                </Button>
                {wallpaperDataUrl && (
                  <Button
                    variant="danger"
                    size="sm"
                    leftIcon={<Trash2 className="h-3.5 w-3.5" />}
                    onClick={() => void removeWallpaper()}
                  >
                    Supprimer
                  </Button>
                )}
              </div>
            </div>

            <div className="mt-4 border-t border-slate-800 pt-3.5">
              <Slider
                label="Niveau de noirceur (voile sombre sur l'image)"
                value={appearance.wallpaperDarkness}
                min={0}
                max={100}
                step={1}
                unit=" %"
                onChange={(val) => updateAppearance({ wallpaperDarkness: val })}
              />
              <p className="mt-1.5 text-[11px] text-slate-500">
                0 % affiche l&apos;image en pleine luminosité ; 60–80 % garantit un contraste optimal pour vos cartes et textes.
              </p>
            </div>
          </div>
        </div>
      </div>
    </Card>
  );
}
