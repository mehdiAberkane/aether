import { useEffect, useMemo, useState } from "react";
import {
  Check,
  Clock,
  Layers,
  Lightbulb,
  Lock,
  Maximize2,
  Mic,
  Monitor,
  Search,
  Sparkles,
} from "lucide-react";
import { useAppStore } from "../../stores/appStore";
import { useEntitiesMap } from "../../stores/entityStore";
import type { PcContextRule, PcContextTrigger } from "../../types/config";
import {
  getEntityDomain,
  getEntityName,
  isEntityToggleable,
} from "../../utils/haEntities";
import { Button } from "../ui/Button";
import { Modal } from "../ui/Modal";
import { Slider } from "../ui/Slider";
import { Switch } from "../ui/Switch";

interface PcRuleEditorModalProps {
  open: boolean;
  editingRule: PcContextRule | null;
  presetDraft?: Partial<PcContextRule> | null;
  onClose: () => void;
  onSave: (rule: PcContextRule) => Promise<void>;
}

const TRIGGER_OPTIONS: Array<{
  trigger: PcContextTrigger;
  label: string;
  description: string;
  icon: typeof Lock;
}> = [
  {
    trigger: "on_air",
    label: "Réunion / On-Air",
    description: "Micro ou webcam actif (Teams, Discord, Meet, Zoom…).",
    icon: Mic,
  },
  {
    trigger: "session_locked",
    label: "Session verrouillée (Win+L)",
    description: "Déclenché au verrouillage de Windows, restauré au retour.",
    icon: Lock,
  },
  {
    trigger: "idle",
    label: "Inactivité PC",
    description: "Aucune activité souris/clavier pendant le seuil défini.",
    icon: Clock,
  },
  {
    trigger: "fullscreen",
    label: "Mode Plein écran",
    description: "Jeu, vidéo ou application en plein écran (filtre optionnel).",
    icon: Maximize2,
  },
  {
    trigger: "app_active",
    label: "Application active",
    description: "Lorsqu'un exécutable précis est au premier plan (ex. Code.exe).",
    icon: Monitor,
  },
];

const RGB_PRESETS: Array<{ label: string; rgb: [number, number, number]; hex: string }> = [
  { label: "On-Air Rouge", rgb: [255, 24, 24], hex: "#ff1818" },
  { label: "Ambre", rgb: [255, 160, 40], hex: "#ffa028" },
  { label: "Bleu Focus", rgb: [56, 189, 248], hex: "#38bdf8" },
  { label: "Violet Gaming", rgb: [168, 85, 247], hex: "#a855f7" },
  { label: "Vert Libre", rgb: [34, 197, 94], hex: "#22c55e" },
  { label: "Blanc chaud", rgb: [255, 232, 196], hex: "#ffe8c4" },
];

function generatePcRuleId(): string {
  return `pc-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;
}

export function PcRuleEditorModal({
  open,
  editingRule,
  presetDraft,
  onClose,
  onSave,
}: PcRuleEditorModalProps) {
  const { portableConfig, pcContext } = useAppStore();
  const entities = useEntitiesMap();

  const [name, setName] = useState("");
  const [trigger, setTrigger] = useState<PcContextTrigger>("on_air");
  const [processFilter, setProcessFilter] = useState("");
  const [targetType, setTargetType] =
    useState<PcContextRule["targetType"]>("entity");
  const [targetId, setTargetId] = useState("");
  const [actionState, setActionState] = useState<"on" | "off">("on");
  const [useBrightness, setUseBrightness] = useState(false);
  const [brightnessPct, setBrightnessPct] = useState(100);
  const [rgbColor, setRgbColor] = useState<[number, number, number] | null>(
    null,
  );
  const [restoreOnEnd, setRestoreOnEnd] = useState(true);
  const [enabled, setEnabled] = useState(true);
  const [entitySearch, setEntitySearch] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    const source = editingRule ?? presetDraft ?? null;
    setName(source?.name ?? "");
    setTrigger(source?.trigger ?? "on_air");
    setProcessFilter(source?.processFilter ?? "");
    setTargetType(source?.targetType ?? "entity");
    setTargetId(source?.targetId ?? "");
    setActionState(source?.actionState ?? "on");
    if (typeof source?.brightness === "number") {
      setUseBrightness(true);
      setBrightnessPct(Math.max(1, Math.round((source.brightness / 255) * 100)));
    } else {
      setUseBrightness(false);
      setBrightnessPct(100);
    }
    setRgbColor(source?.rgbColor ?? null);
    setRestoreOnEnd(source?.restoreOnEnd ?? true);
    setEnabled(source?.enabled ?? true);
    setEntitySearch("");
    setError(null);
  }, [open, editingRule, presetDraft]);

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

  const supportsLightOptions = useMemo(() => {
    if (actionState !== "on") return false;
    if (targetType === "entity") {
      return !targetId || getEntityDomain(targetId) === "light";
    }
    if (targetType === "group") {
      const grp = portableConfig.groups.find((g) => g.id === targetId);
      return !grp || grp.entityIds.some((id) => getEntityDomain(id) === "light");
    }
    return false;
  }, [actionState, targetType, targetId, portableConfig.groups]);

  const handleSubmit = async () => {
    const trimmedName = name.trim();
    if (!trimmedName || trimmedName.length > 100) {
      setError("Veuillez saisir un nom de règle (1 à 100 caractères).");
      return;
    }
    if (trigger === "app_active" && !processFilter.trim()) {
      setError("Indiquez le nom de l'exécutable cible (ex. Code.exe).");
      return;
    }
    if (!targetId.trim()) {
      setError("Sélectionnez une cible (appareil, groupe ou scène).");
      return;
    }

    setSaving(true);
    setError(null);
    try {
      await onSave({
        id: editingRule?.id ?? generatePcRuleId(),
        name: trimmedName,
        enabled,
        trigger,
        processFilter:
          trigger === "app_active" || trigger === "fullscreen"
            ? processFilter.trim() || null
            : null,
        targetType,
        targetId: targetId.trim(),
        actionState: targetType === "scene" ? "on" : actionState,
        brightness:
          supportsLightOptions && useBrightness
            ? Math.max(1, Math.min(255, Math.round((brightnessPct / 100) * 255)))
            : null,
        rgbColor: supportsLightOptions ? rgbColor : null,
        restoreOnEnd: targetType === "scene" ? false : restoreOnEnd,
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
      title={
        editingRule
          ? "Modifier la règle contextuelle PC"
          : "Nouvelle règle contextuelle PC"
      }
      subtitle="Associez un état natif Windows à vos appareils ou groupes avec restauration automatique."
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
              : editingRule
                ? "Mettre à jour"
                : "Créer la règle"}
          </Button>
        </>
      }
    >
      <div className="max-h-[70vh] space-y-4 overflow-y-auto pr-1">
        {/* Nom */}
        <div>
          <label className="mb-1.5 block text-xs font-medium text-slate-300">
            Nom de la règle
          </label>
          <input
            type="text"
            value={name}
            onChange={(e) => setName(e.target.value)}
            maxLength={100}
            placeholder="Ex. Voyant On-Air rouge en réunion"
            className="w-full rounded-lg border border-slate-700 bg-slate-950/70 px-3 py-2 text-xs text-slate-100 placeholder:text-slate-500 focus:border-sky-500 focus:outline-none"
          />
        </div>

        {/* Déclencheur Windows */}
        <div>
          <label className="mb-1.5 block text-xs font-medium text-slate-300">
            Déclencheur Windows
          </label>
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
            {TRIGGER_OPTIONS.map((opt) => {
              const Icon = opt.icon;
              const active = trigger === opt.trigger;
              return (
                <button
                  key={opt.trigger}
                  type="button"
                  onClick={() => setTrigger(opt.trigger)}
                  className={`flex items-start gap-2.5 rounded-xl border p-2.5 text-left transition ${
                    active
                      ? "border-sky-500/60 bg-sky-500/10"
                      : "border-slate-800 bg-slate-950/50 hover:border-slate-700"
                  }`}
                >
                  <div
                    className={`mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-lg ${
                      active
                        ? "bg-sky-500/20 text-sky-300"
                        : "bg-slate-800 text-slate-400"
                    }`}
                  >
                    <Icon className="h-3.5 w-3.5" />
                  </div>
                  <div className="min-w-0">
                    <p className="text-xs font-semibold text-slate-100">
                      {opt.label}
                    </p>
                    <p className="mt-0.5 text-[11px] leading-snug text-slate-400">
                      {opt.description}
                    </p>
                  </div>
                </button>
              );
            })}
          </div>
        </div>

        {/* Filtre processus pour app_active / fullscreen */}
        {(trigger === "app_active" || trigger === "fullscreen") && (
          <div>
            <div className="mb-1.5 flex items-center justify-between gap-2">
              <label className="text-xs font-medium text-slate-300">
                Processus Windows{" "}
                {trigger === "fullscreen" ? "(optionnel)" : "(requis)"}
              </label>
              {pcContext.foregroundProcess && (
                <button
                  type="button"
                  onClick={() =>
                    setProcessFilter(pcContext.foregroundProcess ?? "")
                  }
                  className="text-[11px] text-sky-400 hover:underline"
                >
                  Utiliser actuel : {pcContext.foregroundProcess}
                </button>
              )}
            </div>
            <input
              type="text"
              value={processFilter}
              onChange={(e) => setProcessFilter(e.target.value)}
              placeholder="Ex. Code.exe, vlc.exe, Cyberpunk2077.exe"
              className="w-full rounded-lg border border-slate-700 bg-slate-950/70 px-3 py-2 font-mono text-xs text-slate-100 placeholder:text-slate-500 focus:border-sky-500 focus:outline-none"
            />
          </div>
        )}

        {/* Type de cible */}
        <div>
          <label className="mb-1.5 block text-xs font-medium text-slate-300">
            Cible domotique
          </label>
          <div className="grid grid-cols-3 gap-2">
            {(
              [
                { id: "entity", label: "Appareil", icon: Lightbulb },
                { id: "group", label: "Groupe", icon: Layers },
                { id: "scene", label: "Scène", icon: Sparkles },
              ] as const
            ).map((item) => {
              const Icon = item.icon;
              const selected = targetType === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => {
                    setTargetType(item.id);
                    setTargetId("");
                  }}
                  className={`flex items-center justify-center gap-1.5 rounded-lg border py-2 text-xs font-medium transition ${
                    selected
                      ? "border-sky-500/60 bg-sky-500/15 text-sky-200"
                      : "border-slate-800 bg-slate-950/50 text-slate-400 hover:border-slate-700"
                  }`}
                >
                  <Icon className="h-3.5 w-3.5" />
                  {item.label}
                </button>
              );
            })}
          </div>
        </div>

        {/* Sélecteur de cible */}
        {targetType === "entity" && (
          <div>
            <div className="relative mb-2">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-500" />
              <input
                type="text"
                value={entitySearch}
                onChange={(e) => setEntitySearch(e.target.value)}
                placeholder="Rechercher un appareil…"
                className="w-full rounded-lg border border-slate-700 bg-slate-950/70 py-1.5 pl-8 pr-3 text-xs text-slate-100 placeholder:text-slate-500 focus:border-sky-500 focus:outline-none"
              />
            </div>
            {controllableEntities.length === 0 ? (
              <p className="rounded-lg border border-dashed border-slate-800 px-3 py-3 text-center text-xs text-slate-500">
                Aucun appareil pilotable disponible.
              </p>
            ) : (
              <div className="max-h-36 space-y-1 overflow-y-auto rounded-xl border border-slate-800 bg-slate-950/50 p-1.5">
                {controllableEntities.map((entity) => {
                  const selected = targetId === entity.entity_id;
                  return (
                    <button
                      key={entity.entity_id}
                      type="button"
                      onClick={() => setTargetId(entity.entity_id)}
                      className={`flex w-full items-center justify-between gap-2 rounded-lg px-2.5 py-1.5 text-left text-xs transition ${
                        selected
                          ? "bg-sky-500/15 text-sky-200"
                          : "text-slate-300 hover:bg-slate-800/70"
                      }`}
                    >
                      <div className="min-w-0">
                        <p className="truncate font-medium">
                          {getEntityName(entity)}
                        </p>
                        <p className="truncate font-mono text-[10px] text-slate-500">
                          {entity.entity_id}
                        </p>
                      </div>
                      {selected && (
                        <Check className="h-3.5 w-3.5 shrink-0 text-sky-400" />
                      )}
                    </button>
                  );
                })}
              </div>
            )}
          </div>
        )}

        {targetType === "group" && (
          <div className="max-h-36 space-y-1 overflow-y-auto rounded-xl border border-slate-800 bg-slate-950/50 p-1.5">
            {portableConfig.groups.length === 0 ? (
              <p className="px-3 py-3 text-center text-xs text-slate-500">
                Aucun groupe configuré.
              </p>
            ) : (
              portableConfig.groups.map((grp) => {
                const selected = targetId === grp.id;
                return (
                  <button
                    key={grp.id}
                    type="button"
                    onClick={() => setTargetId(grp.id)}
                    className={`flex w-full items-center justify-between rounded-lg px-2.5 py-1.5 text-left text-xs ${
                      selected
                        ? "bg-sky-500/15 text-sky-200"
                        : "text-slate-300 hover:bg-slate-800/70"
                    }`}
                  >
                    <span className="truncate font-medium">{grp.name}</span>
                    {selected && <Check className="h-3.5 w-3.5 text-sky-400" />}
                  </button>
                );
              })
            )}
          </div>
        )}

        {targetType === "scene" && (
          <div className="max-h-36 space-y-1 overflow-y-auto rounded-xl border border-slate-800 bg-slate-950/50 p-1.5">
            {portableConfig.scenes.length === 0 ? (
              <p className="px-3 py-3 text-center text-xs text-slate-500">
                Aucune scène configurée.
              </p>
            ) : (
              portableConfig.scenes.map((scene) => {
                const selected = targetId === scene.id;
                return (
                  <button
                    key={scene.id}
                    type="button"
                    onClick={() => setTargetId(scene.id)}
                    className={`flex w-full items-center justify-between rounded-lg px-2.5 py-1.5 text-left text-xs ${
                      selected
                        ? "bg-sky-500/15 text-sky-200"
                        : "text-slate-300 hover:bg-slate-800/70"
                    }`}
                  >
                    <span className="truncate font-medium">{scene.name}</span>
                    {selected && <Check className="h-3.5 w-3.5 text-sky-400" />}
                  </button>
                );
              })
            )}
          </div>
        )}

        {/* Action ON / OFF + options lumière */}
        {targetType !== "scene" && (
          <div className="space-y-3 rounded-xl border border-slate-800 bg-slate-950/50 p-3">
            <div className="flex items-center justify-between">
              <span className="text-xs font-medium text-slate-300">
                Action au déclenchement
              </span>
              <div className="inline-flex rounded-lg border border-slate-700 bg-slate-900 p-0.5">
                <button
                  type="button"
                  onClick={() => setActionState("on")}
                  className={`rounded-md px-3 py-1 text-xs font-medium transition ${
                    actionState === "on"
                      ? "bg-emerald-500/20 text-emerald-300"
                      : "text-slate-400 hover:text-slate-200"
                  }`}
                >
                  Allumer
                </button>
                <button
                  type="button"
                  onClick={() => setActionState("off")}
                  className={`rounded-md px-3 py-1 text-xs font-medium transition ${
                    actionState === "off"
                      ? "bg-slate-700 text-slate-100"
                      : "text-slate-400 hover:text-slate-200"
                  }`}
                >
                  Éteindre
                </button>
              </div>
            </div>

            {supportsLightOptions && (
              <>
                <div className="space-y-2 border-t border-slate-800 pt-2.5">
                  <div className="flex items-center justify-between">
                    <span className="text-xs text-slate-300">
                      Forcer une luminosité
                    </span>
                    <Switch
                      checked={useBrightness}
                      onChange={setUseBrightness}
                      aria-label="Forcer une luminosité"
                    />
                  </div>
                  {useBrightness && (
                    <Slider
                      label="Luminosité"
                      value={brightnessPct}
                      min={1}
                      max={100}
                      onChange={setBrightnessPct}
                    />
                  )}
                </div>

                <div className="space-y-2 border-t border-slate-800 pt-2.5">
                  <div className="flex items-center justify-between">
                    <span className="text-xs text-slate-300">
                      Couleur RGB (optionnelle)
                    </span>
                    {rgbColor && (
                      <button
                        type="button"
                        onClick={() => setRgbColor(null)}
                        className="text-[11px] text-slate-400 hover:text-slate-200"
                      >
                        Aucune
                      </button>
                    )}
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {RGB_PRESETS.map((preset) => {
                      const isSelected =
                        rgbColor &&
                        rgbColor[0] === preset.rgb[0] &&
                        rgbColor[1] === preset.rgb[1] &&
                        rgbColor[2] === preset.rgb[2];
                      return (
                        <button
                          key={preset.label}
                          type="button"
                          onClick={() => setRgbColor(preset.rgb)}
                          className={`flex items-center gap-1.5 rounded-lg border px-2 py-1 text-[11px] transition ${
                            isSelected
                              ? "border-sky-400 bg-sky-500/15 text-slate-100"
                              : "border-slate-800 bg-slate-900 text-slate-300 hover:border-slate-700"
                          }`}
                        >
                          <span
                            className="h-2.5 w-2.5 rounded-full"
                            style={{ backgroundColor: preset.hex }}
                          />
                          {preset.label}
                        </button>
                      );
                    })}
                  </div>
                </div>
              </>
            )}

            {/* Snapshot & Restore */}
            <div className="flex items-center justify-between border-t border-slate-800 pt-2.5">
              <div>
                <p className="text-xs font-medium text-slate-200">
                  Restaurer l&apos;état exact à la fin (Snapshot)
                </p>
                <p className="text-[11px] text-slate-400">
                  Mémorise l&apos;état lumineux avant déclenchement et le rétablit automatiquement.
                </p>
              </div>
              <Switch
                checked={restoreOnEnd}
                onChange={setRestoreOnEnd}
                aria-label="Restaurer l'état exact à la fin"
              />
            </div>
          </div>
        )}

        {/* Activation */}
        <div className="flex items-center justify-between rounded-xl border border-slate-800 bg-slate-950/50 px-3.5 py-2.5">
          <span className="text-xs font-medium text-slate-200">
            Règle active
          </span>
          <Switch
            checked={enabled}
            onChange={setEnabled}
            aria-label="Activer cette règle"
          />
        </div>

        {error && (
          <div className="rounded-lg border border-rose-500/40 bg-rose-500/10 px-3 py-2 text-xs text-rose-200">
            {error}
          </div>
        )}
      </div>
    </Modal>
  );
}
