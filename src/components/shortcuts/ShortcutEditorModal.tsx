import { useEffect, useMemo, useState } from "react";
import {
  AlertTriangle,
  AppWindow,
  Check,
  Keyboard,
  Layers,
  Lightbulb,
  Search,
  Sparkles,
  X,
} from "lucide-react";
import { setShortcutRecordingMode } from "../../services/shortcutsService";
import { useAppStore } from "../../stores/appStore";
import { useEntitiesMap } from "../../stores/entityStore";
import type { ShortcutBinding } from "../../types/config";
import {
  getEntityName,
  isEntityToggleable,
} from "../../utils/haEntities";
import { isTauriRuntime } from "../../utils/runtime";
import {
  captureAcceleratorFromEvent,
  generateShortcutId,
  normalizeAcceleratorForCompare,
  splitAcceleratorKeys,
} from "../../utils/shortcutKeys";
import { Button } from "../ui/Button";
import { Modal } from "../ui/Modal";
import { Switch } from "../ui/Switch";

interface ShortcutEditorModalProps {
  open: boolean;
  editingShortcut: ShortcutBinding | null;
  onClose: () => void;
  onSave: (shortcut: ShortcutBinding) => Promise<void>;
}

type ShortcutActionType = ShortcutBinding["actionType"];

const ACTION_OPTIONS: Array<{
  type: ShortcutActionType;
  label: string;
  description: string;
  icon: typeof Lightbulb;
}> = [
  {
    type: "toggle_entity",
    label: "Basculer un appareil",
    description: "Allume ou éteint une ampoule, prise ou interrupteur.",
    icon: Lightbulb,
  },
  {
    type: "toggle_group",
    label: "Basculer un groupe",
    description: "Allume ou éteint tous les appareils d'un groupe.",
    icon: Layers,
  },
  {
    type: "run_scene",
    label: "Lancer une scène",
    description: "Déclenche une scène configurée dans Aether.",
    icon: Sparkles,
  },
  {
    type: "toggle_window",
    label: "Afficher / Masquer Aether",
    description: "Fait apparaître ou masque la fenêtre depuis n'importe où.",
    icon: AppWindow,
  },
];

export function ShortcutEditorModal({
  open,
  editingShortcut,
  onClose,
  onSave,
}: ShortcutEditorModalProps) {
  const { portableConfig } = useAppStore();
  const entities = useEntitiesMap();

  const [accelerator, setAccelerator] = useState("");
  const [recording, setRecording] = useState(false);
  const [captureHint, setCaptureHint] = useState<string | null>(null);
  const [actionType, setActionType] =
    useState<ShortcutActionType>("toggle_entity");
  const [targetId, setTargetId] = useState<string>("");
  const [enabled, setEnabled] = useState(true);
  const [entitySearch, setEntitySearch] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) {
      setRecording(false);
      return;
    }
    if (editingShortcut) {
      setAccelerator(editingShortcut.accelerator);
      setActionType(editingShortcut.actionType);
      setTargetId(editingShortcut.targetId ?? "");
      setEnabled(editingShortcut.enabled);
    } else {
      setAccelerator("");
      setActionType("toggle_entity");
      setTargetId("");
      setEnabled(true);
    }
    setCaptureHint(null);
    setEntitySearch("");
    setError(null);
    setRecording(false);
  }, [open, editingShortcut]);

  // Met en pause les raccourcis globaux Windows pendant la capture pour éviter de les déclencher.
  useEffect(() => {
    if (!isTauriRuntime()) return;
    if (!open || !recording) {
      return;
    }
    void setShortcutRecordingMode(true).catch(() => {});
    return () => {
      void setShortcutRecordingMode(false).catch(() => {});
    };
  }, [open, recording]);

  useEffect(() => {
    if (!open || !recording) return;

    const handleKeyDown = (event: KeyboardEvent) => {
      event.preventDefault();
      event.stopPropagation();

      const result = captureAcceleratorFromEvent(event);
      if (result.cancelled) {
        setRecording(false);
        setCaptureHint(null);
        return;
      }
      if (result.error) {
        setCaptureHint(result.error);
        return;
      }
      if (result.accelerator) {
        setAccelerator(result.accelerator);
        setCaptureHint(null);
        setError(null);
        setRecording(false);
      }
    };

    window.addEventListener("keydown", handleKeyDown, true);
    return () => {
      window.removeEventListener("keydown", handleKeyDown, true);
    };
  }, [open, recording]);

  const controllableEntities = useMemo(() => {
    const query = entitySearch.trim().toLowerCase();
    return Object.values(entities)
      .filter((entity) => isEntityToggleable(entity))
      .filter((entity) => {
        if (!query) return true;
        return (
          getEntityName(entity).toLowerCase().includes(query) ||
          entity.entity_id.toLowerCase().includes(query)
        );
      })
      .sort((a, b) => getEntityName(a).localeCompare(getEntityName(b), "fr"));
  }, [entities, entitySearch]);

  const conflictingShortcut = useMemo(() => {
    const normalized = normalizeAcceleratorForCompare(accelerator);
    if (!normalized) return null;
    return (
      portableConfig.shortcuts.find(
        (sc) =>
          sc.id !== editingShortcut?.id &&
          normalizeAcceleratorForCompare(sc.accelerator) === normalized,
      ) ?? null
    );
  }, [accelerator, portableConfig.shortcuts, editingShortcut]);

  const hasActiveConflict = Boolean(
    conflictingShortcut && enabled && conflictingShortcut.enabled,
  );

  const handleActionTypeChange = (nextType: ShortcutActionType) => {
    setActionType(nextType);
    setTargetId("");
    setError(null);
  };

  const handleSubmit = async () => {
    const trimmedAccel = accelerator.trim();
    if (!trimmedAccel) {
      setError("Veuillez enregistrer une combinaison de touches.");
      return;
    }
    if (hasActiveConflict) {
      setError(
        `La combinaison « ${trimmedAccel} » est déjà active sur un autre raccourci.`,
      );
      return;
    }
    if (actionType !== "toggle_window" && !targetId.trim()) {
      setError("Veuillez sélectionner une cible pour cette action.");
      return;
    }

    setSaving(true);
    setError(null);
    try {
      await onSave({
        id: editingShortcut?.id ?? generateShortcutId(),
        accelerator: trimmedAccel,
        actionType,
        targetId: actionType === "toggle_window" ? null : targetId.trim(),
        enabled,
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
      onClose={() => {
        setRecording(false);
        onClose();
      }}
      title={
        editingShortcut
          ? "Modifier le raccourci global"
          : "Nouveau raccourci global"
      }
      subtitle="Enregistrez une combinaison Windows fonctionnant même lorsque Aether est réduit dans la zone de notification."
      footer={
        <>
          <Button
            variant="ghost"
            onClick={() => {
              setRecording(false);
              onClose();
            }}
            disabled={saving}
          >
            Annuler
          </Button>
          <Button
            variant="primary"
            onClick={() => void handleSubmit()}
            disabled={saving || hasActiveConflict}
          >
            {saving
              ? "Enregistrement…"
              : editingShortcut
                ? "Mettre à jour"
                : "Créer le raccourci"}
          </Button>
        </>
      }
    >
      <div className="space-y-5">
        {/* Capture de la combinaison */}
        <div>
          <label className="mb-1.5 block text-xs font-medium text-slate-300">
            Combinaison de touches
          </label>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => {
                setCaptureHint(null);
                setRecording((prev) => !prev);
              }}
              className={`flex flex-1 items-center justify-between gap-3 rounded-xl border px-4 py-3 text-left transition ${
                recording
                  ? "border-sky-400 bg-sky-500/10 ring-2 ring-sky-500/30"
                  : "border-slate-700 bg-slate-950/70 hover:border-slate-600"
              }`}
            >
              <div className="flex items-center gap-3 min-w-0">
                <Keyboard
                  className={`h-4 w-4 shrink-0 ${
                    recording ? "text-sky-400 animate-pulse" : "text-slate-400"
                  }`}
                />
                {recording ? (
                  <span className="text-xs font-medium text-sky-300">
                    Appuyez sur votre combinaison (Échap pour annuler)…
                  </span>
                ) : accelerator ? (
                  <span className="flex flex-wrap items-center gap-1">
                    {splitAcceleratorKeys(accelerator).map((key, idx) => (
                      <span key={`${key}-${idx}`} className="flex items-center gap-1">
                        {idx > 0 && (
                          <span className="text-[11px] text-slate-500">+</span>
                        )}
                        <kbd className="rounded-md border border-slate-700 bg-slate-800 px-2 py-0.5 font-mono text-xs font-semibold text-sky-300">
                          {key}
                        </kbd>
                      </span>
                    ))}
                  </span>
                ) : (
                  <span className="text-xs text-slate-500">
                    Cliquez ici puis appuyez sur une combinaison (ex. Ctrl+Alt+L)
                  </span>
                )}
              </div>
              <span className="shrink-0 text-[11px] font-medium text-slate-400">
                {recording ? "En écoute…" : accelerator ? "Modifier" : "Capturer"}
              </span>
            </button>

            {accelerator && !recording && (
              <button
                type="button"
                onClick={() => setAccelerator("")}
                title="Effacer la combinaison"
                aria-label="Effacer la combinaison"
                className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-slate-700 bg-slate-900 text-slate-400 hover:border-slate-600 hover:text-slate-200"
              >
                <X className="h-4 w-4" />
              </button>
            )}
          </div>

          {captureHint && (
            <p className="mt-1.5 text-xs text-amber-300">{captureHint}</p>
          )}

          {conflictingShortcut && (
            <div
              className={`mt-2 flex items-start gap-2 rounded-lg border px-3 py-2 text-xs ${
                hasActiveConflict
                  ? "border-rose-500/40 bg-rose-500/10 text-rose-200"
                  : "border-amber-500/30 bg-amber-500/10 text-amber-200"
              }`}
            >
              <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
              <span>
                {hasActiveConflict
                  ? `Doublon détecté : « ${conflictingShortcut.accelerator} » est déjà utilisé par un raccourci actif.`
                  : `Note : « ${conflictingShortcut.accelerator} » est déjà configuré sur un raccourci désactivé.`}
              </span>
            </div>
          )}
        </div>

        {/* Type d'action */}
        <div>
          <label className="mb-1.5 block text-xs font-medium text-slate-300">
            Action à déclencher
          </label>
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
            {ACTION_OPTIONS.map((option) => {
              const Icon = option.icon;
              const selected = actionType === option.type;
              return (
                <button
                  key={option.type}
                  type="button"
                  onClick={() => handleActionTypeChange(option.type)}
                  className={`flex items-start gap-2.5 rounded-xl border p-3 text-left transition ${
                    selected
                      ? "border-sky-500/60 bg-sky-500/10"
                      : "border-slate-800 bg-slate-950/50 hover:border-slate-700"
                  }`}
                >
                  <div
                    className={`mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-lg ${
                      selected
                        ? "bg-sky-500/20 text-sky-300"
                        : "bg-slate-800 text-slate-400"
                    }`}
                  >
                    <Icon className="h-4 w-4" />
                  </div>
                  <div className="min-w-0">
                    <p className="text-xs font-semibold text-slate-100">
                      {option.label}
                    </p>
                    <p className="mt-0.5 text-[11px] leading-snug text-slate-400">
                      {option.description}
                    </p>
                  </div>
                </button>
              );
            })}
          </div>
        </div>

        {/* Sélecteur de cible selon le type d'action */}
        {actionType === "toggle_entity" && (
          <div>
            <label className="mb-1.5 block text-xs font-medium text-slate-300">
              Appareil cible
            </label>
            <div className="relative mb-2">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-500" />
              <input
                type="text"
                value={entitySearch}
                onChange={(e) => setEntitySearch(e.target.value)}
                placeholder="Filtrer par nom ou entity_id…"
                className="w-full rounded-lg border border-slate-700 bg-slate-950/70 py-1.5 pl-8 pr-3 text-xs text-slate-100 placeholder:text-slate-500 focus:border-sky-500 focus:outline-none"
              />
            </div>
            {controllableEntities.length === 0 ? (
              <p className="rounded-lg border border-dashed border-slate-800 px-3 py-4 text-center text-xs text-slate-500">
                Aucun appareil pilotable disponible. Connectez Home Assistant ou ajustez votre recherche.
              </p>
            ) : (
              <div className="max-h-44 space-y-1 overflow-y-auto rounded-xl border border-slate-800 bg-slate-950/50 p-1.5">
                {controllableEntities.map((entity) => {
                  const selected = targetId === entity.entity_id;
                  return (
                    <button
                      key={entity.entity_id}
                      type="button"
                      onClick={() => setTargetId(entity.entity_id)}
                      className={`flex w-full items-center justify-between gap-2 rounded-lg px-2.5 py-2 text-left text-xs transition ${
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
                      {selected && <Check className="h-4 w-4 shrink-0 text-sky-400" />}
                    </button>
                  );
                })}
              </div>
            )}
          </div>
        )}

        {actionType === "toggle_group" && (
          <div>
            <label className="mb-1.5 block text-xs font-medium text-slate-300">
              Groupe cible
            </label>
            {portableConfig.groups.length === 0 ? (
              <p className="rounded-lg border border-dashed border-slate-800 px-3 py-4 text-center text-xs text-slate-500">
                Aucun groupe configuré. Créez d'abord un groupe dans l'onglet Groupes.
              </p>
            ) : (
              <div className="max-h-44 space-y-1 overflow-y-auto rounded-xl border border-slate-800 bg-slate-950/50 p-1.5">
                {portableConfig.groups.map((group) => {
                  const selected = targetId === group.id;
                  return (
                    <button
                      key={group.id}
                      type="button"
                      onClick={() => setTargetId(group.id)}
                      className={`flex w-full items-center justify-between gap-2 rounded-lg px-2.5 py-2 text-left text-xs transition ${
                        selected
                          ? "bg-sky-500/15 text-sky-200"
                          : "text-slate-300 hover:bg-slate-800/70"
                      }`}
                    >
                      <div className="min-w-0">
                        <p className="truncate font-medium">{group.name}</p>
                        <p className="text-[10px] text-slate-500">
                          {group.entityIds.length} appareil(s)
                        </p>
                      </div>
                      {selected && <Check className="h-4 w-4 shrink-0 text-sky-400" />}
                    </button>
                  );
                })}
              </div>
            )}
          </div>
        )}

        {actionType === "run_scene" && (
          <div>
            <label className="mb-1.5 block text-xs font-medium text-slate-300">
              Scène cible
            </label>
            {portableConfig.scenes.length === 0 ? (
              <p className="rounded-lg border border-dashed border-slate-800 px-3 py-4 text-center text-xs text-slate-500">
                Aucune scène configurée pour le moment. Vous pourrez en créer dans l'onglet Scènes &amp; Logiques.
              </p>
            ) : (
              <div className="max-h-44 space-y-1 overflow-y-auto rounded-xl border border-slate-800 bg-slate-950/50 p-1.5">
                {portableConfig.scenes.map((scene) => {
                  const selected = targetId === scene.id;
                  return (
                    <button
                      key={scene.id}
                      type="button"
                      onClick={() => setTargetId(scene.id)}
                      className={`flex w-full items-center justify-between gap-2 rounded-lg px-2.5 py-2 text-left text-xs transition ${
                        selected
                          ? "bg-sky-500/15 text-sky-200"
                          : "text-slate-300 hover:bg-slate-800/70"
                      }`}
                    >
                      <div className="min-w-0">
                        <p className="truncate font-medium">{scene.name}</p>
                        <p className="text-[10px] text-slate-500">
                          {scene.actions.length} action(s)
                        </p>
                      </div>
                      {selected && <Check className="h-4 w-4 shrink-0 text-sky-400" />}
                    </button>
                  );
                })}
              </div>
            )}
          </div>
        )}

        {/* Activation */}
        <div className="flex items-center justify-between rounded-xl border border-slate-800 bg-slate-950/50 px-3.5 py-2.5">
          <div>
            <p className="text-xs font-medium text-slate-200">
              Activer ce raccourci
            </p>
            <p className="text-[11px] text-slate-400">
              Les raccourcis désactivés sont conservés mais libérés auprès de Windows.
            </p>
          </div>
          <Switch
            checked={enabled}
            onChange={setEnabled}
            aria-label="Activer ce raccourci"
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
