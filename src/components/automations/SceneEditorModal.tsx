import { useEffect, useMemo, useState } from "react";
import {
  Briefcase,
  Camera,
  Check,
  Coffee,
  Film,
  Flame,
  Gamepad2,
  Moon,
  Search,
  Sparkles,
  Sun,
  Trash2,
} from "lucide-react";
import { useEntitiesMap } from "../../stores/entityStore";
import type { Scene, SceneAction } from "../../types/config";
import { captureSceneActionsFromEntities } from "../../utils/automationEngine";
import {
  getEntityDomain,
  getEntityName,
  isEntityToggleable,
} from "../../utils/haEntities";
import { Button } from "../ui/Button";
import { Modal } from "../ui/Modal";
import { Slider } from "../ui/Slider";

interface SceneEditorModalProps {
  open: boolean;
  editingScene: Scene | null;
  onClose: () => void;
  onSave: (scene: Scene) => Promise<void>;
}

export const SCENE_ICONS: Array<{
  id: string;
  label: string;
  icon: typeof Sparkles;
}> = [
  { id: "sparkles", label: "Ambiance", icon: Sparkles },
  { id: "moon", label: "Nuit", icon: Moon },
  { id: "sun", label: "Matin", icon: Sun },
  { id: "gamepad", label: "Gaming", icon: Gamepad2 },
  { id: "film", label: "Cinéma", icon: Film },
  { id: "briefcase", label: "Travail", icon: Briefcase },
  { id: "coffee", label: "Détente", icon: Coffee },
  { id: "flame", label: "Chaleureux", icon: Flame },
];

const RGB_SWATCHES: Array<{ label: string; rgb: [number, number, number]; hex: string }> = [
  { label: "Blanc chaud", rgb: [255, 224, 178], hex: "#ffe0b2" },
  { label: "Cyan", rgb: [56, 189, 248], hex: "#38bdf8" },
  { label: "Violet", rgb: [168, 85, 247], hex: "#a855f7" },
  { label: "Rouge", rgb: [255, 48, 48], hex: "#ff3030" },
  { label: "Ambre", rgb: [255, 145, 30], hex: "#ff911e" },
  { label: "Vert", rgb: [34, 197, 94], hex: "#22c55e" },
];

export function getSceneIconComponent(iconId?: string | null) {
  return (
    SCENE_ICONS.find((item) => item.id === iconId)?.icon ?? Sparkles
  );
}

function generateSceneId(): string {
  return `scene-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;
}

export function SceneEditorModal({
  open,
  editingScene,
  onClose,
  onSave,
}: SceneEditorModalProps) {
  const entities = useEntitiesMap();

  const [name, setName] = useState("");
  const [icon, setIcon] = useState("sparkles");
  const [actions, setActions] = useState<SceneAction[]>([]);
  const [entitySearch, setEntitySearch] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    if (editingScene) {
      setName(editingScene.name);
      setIcon(editingScene.icon ?? "sparkles");
      setActions(editingScene.actions.map((a) => ({ ...a })));
    } else {
      setName("");
      setIcon("sparkles");
      setActions([]);
    }
    setEntitySearch("");
    setError(null);
  }, [open, editingScene]);

  const controllableEntities = useMemo(() => {
    const q = entitySearch.trim().toLowerCase();
    return Object.values(entities)
      .filter((entity) => isEntityToggleable(entity))
      .filter((entity) =>
        q
          ? getEntityName(entity).toLowerCase().includes(q) ||
            entity.entity_id.toLowerCase().includes(q)
          : true,
      )
      .sort((a, b) => getEntityName(a).localeCompare(getEntityName(b), "fr"));
  }, [entities, entitySearch]);

  const includedIds = useMemo(
    () => new Set(actions.map((a) => a.entityId)),
    [actions],
  );

  const toggleEntityInScene = (entityId: string) => {
    if (includedIds.has(entityId)) {
      setActions((prev) => prev.filter((a) => a.entityId !== entityId));
    } else {
      const captured = captureSceneActionsFromEntities([entityId], entities);
      if (captured.length > 0) {
        setActions((prev) => [...prev, captured[0]]);
      } else {
        setActions((prev) => [...prev, { entityId, state: "on" }]);
      }
    }
  };

  const handleCaptureSelectedCurrentState = () => {
    const ids =
      actions.length > 0
        ? actions.map((a) => a.entityId)
        : controllableEntities.slice(0, 12).map((e) => e.entity_id);
    if (ids.length === 0) return;
    setActions(captureSceneActionsFromEntities(ids, entities));
  };

  const updateAction = (entityId: string, patch: Partial<SceneAction>) => {
    setActions((prev) =>
      prev.map((a) => (a.entityId === entityId ? { ...a, ...patch } : a)),
    );
  };

  const handleSubmit = async () => {
    const trimmed = name.trim();
    if (!trimmed || trimmed.length > 100) {
      setError("Veuillez saisir un nom de scène (1 à 100 caractères).");
      return;
    }
    if (actions.length === 0) {
      setError("Sélectionnez au moins un appareil dans la scène.");
      return;
    }

    setSaving(true);
    setError(null);
    try {
      await onSave({
        id: editingScene?.id ?? generateSceneId(),
        name: trimmed,
        icon,
        actions,
      });
      onClose();
    } catch (err: unknown) {
      setError(String(err));
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={editingScene ? "Modifier la scène" : "Nouvelle scène d'ambiance"}
      subtitle="Capturez l'état actuel de vos appareils ou ajustez chaque lumière manuellement."
      footer={
        <>
          <Button variant="ghost" onClick={onClose} disabled={saving}>
            Annuler
          </Button>
          <Button
            variant="primary"
            onClick={() => void handleSubmit()}
            disabled={saving}
          >
            {saving
              ? "Enregistrement…"
              : editingScene
                ? "Mettre à jour"
                : "Créer la scène"}
          </Button>
        </>
      }
    >
      <div className="max-h-[70vh] space-y-4 overflow-y-auto pr-1">
        {/* Nom */}
        <div>
          <label className="mb-1.5 block text-xs font-medium text-slate-300">
            Nom de la scène
          </label>
          <input
            type="text"
            value={name}
            onChange={(e) => setName(e.target.value)}
            maxLength={100}
            placeholder="Ex. Cinéma, Gaming, Nuit, Focus…"
            className="w-full rounded-lg border border-slate-700 bg-slate-950/70 px-3 py-2 text-xs text-slate-100 placeholder:text-slate-500 focus:border-sky-500 focus:outline-none"
          />
        </div>

        {/* Icône */}
        <div>
          <label className="mb-1.5 block text-xs font-medium text-slate-300">
            Icône
          </label>
          <div className="flex flex-wrap gap-1.5">
            {SCENE_ICONS.map((opt) => {
              const Icon = opt.icon;
              const selected = icon === opt.id;
              return (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => setIcon(opt.id)}
                  className={`flex cursor-pointer items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs transition ${
                    selected
                      ? "border-sky-400 bg-sky-500/15 text-sky-200"
                      : "border-slate-800 bg-slate-950/50 text-slate-400 hover:border-slate-700"
                  }`}
                >
                  <Icon className="h-3.5 w-3.5" />
                  {opt.label}
                </button>
              );
            })}
          </div>
        </div>

        {/* Sélecteur d'appareils + bouton Capture */}
        <div>
          <div className="mb-1.5 flex flex-wrap items-center justify-between gap-2">
            <label className="text-xs font-medium text-slate-300">
              Appareils inclus ({actions.length})
            </label>
            <Button
              variant="secondary"
              size="sm"
              leftIcon={<Camera className="h-3.5 w-3.5" />}
              onClick={handleCaptureSelectedCurrentState}
              disabled={controllableEntities.length === 0}
            >
              {actions.length > 0
                ? "Recapturer l'état actuel"
                : "Capturer l'état actuel"}
            </Button>
          </div>

          <div className="relative mb-2">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-500" />
            <input
              type="text"
              value={entitySearch}
              onChange={(e) => setEntitySearch(e.target.value)}
              placeholder="Ajouter ou retirer un appareil…"
              className="w-full rounded-lg border border-slate-700 bg-slate-950/70 py-1.5 pl-8 pr-3 text-xs text-slate-100 placeholder:text-slate-500 focus:border-sky-500 focus:outline-none"
            />
          </div>

          <div className="max-h-32 space-y-1 overflow-y-auto rounded-xl border border-slate-800 bg-slate-950/50 p-1.5">
            {controllableEntities.length === 0 ? (
              <p className="px-3 py-3 text-center text-xs text-slate-500">
                Aucun appareil pilotable disponible.
              </p>
            ) : (
              controllableEntities.map((entity) => {
                const checked = includedIds.has(entity.entity_id);
                return (
                  <button
                    key={entity.entity_id}
                    type="button"
                    onClick={() => toggleEntityInScene(entity.entity_id)}
                    className={`flex w-full cursor-pointer items-center justify-between gap-2 rounded-lg px-2.5 py-1.5 text-left text-xs transition ${
                      checked
                        ? "bg-sky-500/15 text-sky-200"
                        : "text-slate-300 hover:bg-slate-800/70"
                    }`}
                  >
                    <span className="truncate font-medium">
                      {getEntityName(entity)}
                    </span>
                    {checked && (
                      <Check className="h-3.5 w-3.5 shrink-0 text-sky-400" />
                    )}
                  </button>
                );
              })
            )}
          </div>
        </div>

        {/* Configuration fine de chaque action de scène */}
        {actions.length > 0 && (
          <div className="space-y-2">
            <p className="text-xs font-medium text-slate-300">
              État mémorisé par appareil
            </p>
            {actions.map((action) => {
              const ent = entities[action.entityId];
              const label = ent ? getEntityName(ent) : action.entityId;
              const isLight = getEntityDomain(action.entityId) === "light";
              const pct =
                typeof action.brightness === "number"
                  ? Math.max(1, Math.round((action.brightness / 255) * 100))
                  : 100;

              return (
                <div
                  key={action.entityId}
                  className="space-y-2.5 rounded-xl border border-slate-800 bg-slate-950/60 p-3"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="truncate text-xs font-medium text-slate-100">
                      {label}
                    </span>
                    <div className="flex items-center gap-1.5">
                      <div className="inline-flex rounded-lg border border-slate-700 bg-slate-900 p-0.5">
                        <button
                          type="button"
                          onClick={() =>
                            updateAction(action.entityId, { state: "on" })
                          }
                          className={`cursor-pointer rounded px-2 py-0.5 text-[11px] font-medium ${
                            action.state === "on"
                              ? "bg-emerald-500/20 text-emerald-300"
                              : "text-slate-400"
                          }`}
                        >
                          ON
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            updateAction(action.entityId, {
                              state: "off",
                              brightness: null,
                              rgbColor: null,
                              colorTempKelvin: null,
                            })
                          }
                          className={`cursor-pointer rounded px-2 py-0.5 text-[11px] font-medium ${
                            action.state === "off"
                              ? "bg-slate-700 text-slate-100"
                              : "text-slate-400"
                          }`}
                        >
                          OFF
                        </button>
                      </div>
                      <button
                        type="button"
                        onClick={() => toggleEntityInScene(action.entityId)}
                        aria-label={`Retirer ${label}`}
                        className="cursor-pointer rounded p-1 text-slate-500 hover:text-rose-400"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>

                  {isLight && action.state === "on" && (
                    <div className="space-y-2 border-t border-slate-800/80 pt-2">
                      <Slider
                        label="Luminosité"
                        value={pct}
                        min={1}
                        max={100}
                        onChange={(val) =>
                          updateAction(action.entityId, {
                            brightness: Math.max(
                              1,
                              Math.min(255, Math.round((val / 100) * 255)),
                            ),
                          })
                        }
                      />
                      <div className="flex flex-wrap items-center gap-1.5">
                        {RGB_SWATCHES.map((swatch) => {
                          const active =
                            action.rgbColor &&
                            action.rgbColor[0] === swatch.rgb[0] &&
                            action.rgbColor[1] === swatch.rgb[1] &&
                            action.rgbColor[2] === swatch.rgb[2];
                          return (
                            <button
                              key={swatch.label}
                              type="button"
                              onClick={() =>
                                updateAction(action.entityId, {
                                  rgbColor: swatch.rgb,
                                  colorTempKelvin: null,
                                })
                              }
                              title={swatch.label}
                              className={`h-5 w-5 cursor-pointer rounded-full border transition ${
                                active
                                  ? "scale-110 border-white ring-2 ring-sky-400"
                                  : "border-white/25 hover:scale-105"
                              }`}
                              style={{ backgroundColor: swatch.hex }}
                            />
                          );
                        })}
                        {action.rgbColor && (
                          <button
                            type="button"
                            onClick={() =>
                              updateAction(action.entityId, { rgbColor: null })
                            }
                            className="ml-1 cursor-pointer text-[10px] text-slate-400 hover:text-slate-200"
                          >
                            Effacer couleur
                          </button>
                        )}
                      </div>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}

        {error && (
          <div className="rounded-lg border border-rose-500/40 bg-rose-500/10 px-3 py-2 text-xs text-rose-200">
            {error}
          </div>
        )}
      </div>
    </Modal>
  );
}
