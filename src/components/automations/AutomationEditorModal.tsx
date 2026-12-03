import { useEffect, useMemo, useState } from "react";
import {
  Clock,
  Monitor,
  Play,
  Plus,
  Power,
  Trash2,
  Zap,
} from "lucide-react";
import { useAppStore } from "../../stores/appStore";
import { useEntitiesMap } from "../../stores/entityStore";
import type {
  AutomationAction,
  AutomationCondition,
  AutomationRule,
  AutomationTrigger,
} from "../../types/config";
import { getEntityName, isEntityToggleable } from "../../utils/haEntities";
import { Button } from "../ui/Button";
import { Modal } from "../ui/Modal";
import { Switch } from "../ui/Switch";

interface AutomationEditorModalProps {
  open: boolean;
  editingRule: AutomationRule | null;
  onClose: () => void;
  onSave: (rule: AutomationRule) => Promise<void>;
}

const TRIGGER_KINDS: Array<{
  kind: AutomationTrigger["kind"];
  label: string;
  icon: typeof Clock;
}> = [
  { kind: "time", label: "Horaire (HH:MM)", icon: Clock },
  { kind: "entity_state", label: "État d'un appareil", icon: Zap },
  { kind: "app_start", label: "Démarrage d'Aether", icon: Power },
  { kind: "pc_event", label: "Événement PC Windows", icon: Monitor },
];

const PC_EVENTS = [
  { value: "session_locked", label: "Session verrouillée (Win+L)" },
  { value: "session_unlocked", label: "Session déverrouillée" },
  { value: "idle_start", label: "PC inactif" },
  { value: "idle_end", label: "Activité PC reprise" },
  { value: "on_air_start", label: "Réunion On-Air démarrée" },
  { value: "on_air_end", label: "Réunion On-Air terminée" },
  { value: "fullscreen_start", label: "Entrée plein écran" },
  { value: "fullscreen_end", label: "Sortie plein écran" },
];

function generateRuleId(): string {
  return `auto-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;
}

export function AutomationEditorModal({
  open,
  editingRule,
  onClose,
  onSave,
}: AutomationEditorModalProps) {
  const { portableConfig } = useAppStore();
  const entities = useEntitiesMap();

  const [name, setName] = useState("");
  const [enabled, setEnabled] = useState(true);
  const [trigger, setTrigger] = useState<AutomationTrigger>({
    kind: "time",
    time: "23:00",
  });
  const [conditions, setConditions] = useState<AutomationCondition[]>([]);
  const [actions, setActions] = useState<AutomationAction[]>([]);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const allEntities = useMemo(
    () =>
      Object.values(entities).sort((a, b) =>
        getEntityName(a).localeCompare(getEntityName(b), "fr"),
      ),
    [entities],
  );

  const toggleableEntities = useMemo(
    () => allEntities.filter((e) => isEntityToggleable(e)),
    [allEntities],
  );

  useEffect(() => {
    if (!open) return;
    if (editingRule) {
      setName(editingRule.name);
      setEnabled(editingRule.enabled);
      setTrigger({ ...editingRule.trigger });
      setConditions(editingRule.conditions.map((c) => ({ ...c })));
      setActions(editingRule.actions.map((a) => ({ ...a })));
    } else {
      setName("");
      setEnabled(true);
      setTrigger({ kind: "time", time: "23:00" });
      setConditions([]);
      setActions([
        {
          kind: "entity_set",
          targetId: toggleableEntities[0]?.entity_id ?? "",
          state: "off",
        },
      ]);
    }
    setError(null);
  }, [open, editingRule, toggleableEntities]);

  const handleTriggerKindChange = (kind: AutomationTrigger["kind"]) => {
    if (kind === "time") {
      setTrigger({ kind: "time", time: "23:00" });
    } else if (kind === "entity_state") {
      setTrigger({
        kind: "entity_state",
        entityId: allEntities[0]?.entity_id ?? "",
        toState: "on",
      });
    } else if (kind === "pc_event") {
      setTrigger({ kind: "pc_event", event: "session_locked" });
    } else {
      setTrigger({ kind: "app_start" });
    }
  };

  const addCondition = (kind: "time_range" | "entity_state") => {
    if (kind === "time_range") {
      setConditions((prev) => [
        ...prev,
        { kind: "time_range", after: "18:00", before: "23:59" },
      ]);
    } else {
      setConditions((prev) => [
        ...prev,
        {
          kind: "entity_state",
          entityId: allEntities[0]?.entity_id ?? "",
          state: "on",
        },
      ]);
    }
  };

  const addAction = (kind: AutomationAction["kind"]) => {
    if (kind === "entity_set") {
      setActions((prev) => [
        ...prev,
        {
          kind: "entity_set",
          targetId: toggleableEntities[0]?.entity_id ?? "",
          state: "on",
        },
      ]);
    } else if (kind === "group_set") {
      setActions((prev) => [
        ...prev,
        {
          kind: "group_set",
          targetId: portableConfig.groups[0]?.id ?? "",
          state: "off",
        },
      ]);
    } else if (kind === "run_scene") {
      setActions((prev) => [
        ...prev,
        {
          kind: "run_scene",
          targetId: portableConfig.scenes[0]?.id ?? "",
        },
      ]);
    } else {
      setActions((prev) => [...prev, { kind: "wait", delaySeconds: 5 }]);
    }
  };

  const handleSubmit = async () => {
    const trimmedName = name.trim();
    if (!trimmedName || trimmedName.length > 100) {
      setError("Veuillez saisir un nom de règle (1 à 100 caractères).");
      return;
    }
    if (actions.length === 0) {
      setError("Ajoutez au moins une action à exécuter.");
      return;
    }

    setSaving(true);
    setError(null);
    try {
      await onSave({
        id: editingRule?.id ?? generateRuleId(),
        name: trimmedName,
        enabled,
        trigger,
        conditions,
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
      title={
        editingRule
          ? "Modifier l'automatisation"
          : "Nouvelle règle Quand / Si / Alors"
      }
      subtitle="Créez une logique exécutée automatiquement par Aether."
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
            placeholder="Ex. Extinction automatique à 23h00"
            className="w-full rounded-lg border border-slate-700 bg-slate-950/70 px-3 py-2 text-xs text-slate-100 placeholder:text-slate-500 focus:border-sky-500 focus:outline-none"
          />
        </div>

        {/* QUAND */}
        <div className="space-y-2.5 rounded-xl border border-slate-800 bg-slate-950/50 p-3">
          <p className="text-[11px] font-semibold uppercase tracking-wide text-sky-400">
            1. Quand (Déclencheur)
          </p>
          <div className="grid grid-cols-2 gap-1.5">
            {TRIGGER_KINDS.map((opt) => {
              const Icon = opt.icon;
              const selected = trigger.kind === opt.kind;
              return (
                <button
                  key={opt.kind}
                  type="button"
                  onClick={() => handleTriggerKindChange(opt.kind)}
                  className={`flex cursor-pointer items-center gap-2 rounded-lg border px-2.5 py-2 text-xs transition ${
                    selected
                      ? "border-sky-400 bg-sky-500/15 text-sky-200"
                      : "border-slate-800 bg-slate-900/60 text-slate-400 hover:border-slate-700"
                  }`}
                >
                  <Icon className="h-3.5 w-3.5 shrink-0" />
                  <span className="truncate">{opt.label}</span>
                </button>
              );
            })}
          </div>

          {trigger.kind === "time" && (
            <div className="flex items-center gap-2 pt-1">
              <span className="text-xs text-slate-400">Tous les jours à</span>
              <input
                type="time"
                value={trigger.time ?? "23:00"}
                onChange={(e) =>
                  setTrigger({ kind: "time", time: e.target.value })
                }
                className="rounded-lg border border-slate-700 bg-slate-900 px-2.5 py-1 text-xs text-slate-100 focus:border-sky-500 focus:outline-none"
              />
            </div>
          )}

          {trigger.kind === "entity_state" && (
            <div className="grid grid-cols-1 gap-2 pt-1 sm:grid-cols-3">
              <select
                value={trigger.entityId ?? ""}
                onChange={(e) =>
                  setTrigger({ ...trigger, entityId: e.target.value })
                }
                className="sm:col-span-2 rounded-lg border border-slate-700 bg-slate-900 px-2.5 py-1.5 text-xs text-slate-100 focus:border-sky-500 focus:outline-none"
              >
                <option value="">Sélectionner une entité…</option>
                {allEntities.map((ent) => (
                  <option key={ent.entity_id} value={ent.entity_id}>
                    {getEntityName(ent)} ({ent.entity_id})
                  </option>
                ))}
              </select>
              <input
                type="text"
                value={trigger.toState ?? ""}
                onChange={(e) =>
                  setTrigger({ ...trigger, toState: e.target.value })
                }
                placeholder="État (ex. on, off)"
                className="rounded-lg border border-slate-700 bg-slate-900 px-2.5 py-1.5 text-xs text-slate-100 placeholder:text-slate-500 focus:border-sky-500 focus:outline-none"
              />
            </div>
          )}

          {trigger.kind === "pc_event" && (
            <select
              value={trigger.event ?? "session_locked"}
              onChange={(e) =>
                setTrigger({ kind: "pc_event", event: e.target.value })
              }
              className="w-full rounded-lg border border-slate-700 bg-slate-900 px-2.5 py-1.5 text-xs text-slate-100 focus:border-sky-500 focus:outline-none"
            >
              {PC_EVENTS.map((ev) => (
                <option key={ev.value} value={ev.value}>
                  {ev.label}
                </option>
              ))}
            </select>
          )}
        </div>

        {/* SI (Conditions optionnelles) */}
        <div className="space-y-2.5 rounded-xl border border-slate-800 bg-slate-950/50 p-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="text-[11px] font-semibold uppercase tracking-wide text-amber-400">
              2. Si (Conditions optionnelles)
            </p>
            <div className="flex items-center gap-1.5">
              <Button
                variant="ghost"
                size="sm"
                leftIcon={<Plus className="h-3 w-3" />}
                onClick={() => addCondition("time_range")}
              >
                Plage horaire
              </Button>
              <Button
                variant="ghost"
                size="sm"
                leftIcon={<Plus className="h-3 w-3" />}
                onClick={() => addCondition("entity_state")}
              >
                État entité
              </Button>
            </div>
          </div>

          {conditions.length === 0 ? (
            <p className="text-[11px] text-slate-500">
              Aucune condition : la règle s&apos;exécutera à chaque déclenchement.
            </p>
          ) : (
            <div className="space-y-2">
              {conditions.map((cond, idx) => (
                <div
                  key={idx}
                  className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-slate-800 bg-slate-900/70 p-2"
                >
                  {cond.kind === "time_range" ? (
                    <div className="flex items-center gap-2 text-xs text-slate-300">
                      <span>Entre</span>
                      <input
                        type="time"
                        value={cond.after ?? "18:00"}
                        onChange={(e) =>
                          setConditions((prev) =>
                            prev.map((c, i) =>
                              i === idx ? { ...c, after: e.target.value } : c,
                            ),
                          )
                        }
                        className="rounded border border-slate-700 bg-slate-950 px-2 py-0.5 text-xs text-slate-100"
                      />
                      <span>et</span>
                      <input
                        type="time"
                        value={cond.before ?? "23:59"}
                        onChange={(e) =>
                          setConditions((prev) =>
                            prev.map((c, i) =>
                              i === idx ? { ...c, before: e.target.value } : c,
                            ),
                          )
                        }
                        className="rounded border border-slate-700 bg-slate-950 px-2 py-0.5 text-xs text-slate-100"
                      />
                    </div>
                  ) : (
                    <div className="flex flex-1 flex-wrap items-center gap-2">
                      <select
                        value={cond.entityId ?? ""}
                        onChange={(e) =>
                          setConditions((prev) =>
                            prev.map((c, i) =>
                              i === idx ? { ...c, entityId: e.target.value } : c,
                            ),
                          )
                        }
                        className="min-w-0 flex-1 rounded border border-slate-700 bg-slate-950 px-2 py-1 text-xs text-slate-100"
                      >
                        <option value="">Entité…</option>
                        {allEntities.map((ent) => (
                          <option key={ent.entity_id} value={ent.entity_id}>
                            {getEntityName(ent)}
                          </option>
                        ))}
                      </select>
                      <input
                        type="text"
                        value={cond.state ?? "on"}
                        onChange={(e) =>
                          setConditions((prev) =>
                            prev.map((c, i) =>
                              i === idx ? { ...c, state: e.target.value } : c,
                            ),
                          )
                        }
                        placeholder="on / off"
                        className="w-20 rounded border border-slate-700 bg-slate-950 px-2 py-1 text-xs text-slate-100"
                      />
                    </div>
                  )}

                  <button
                    type="button"
                    onClick={() =>
                      setConditions((prev) => prev.filter((_, i) => i !== idx))
                    }
                    aria-label="Supprimer cette condition"
                    className="cursor-pointer rounded p-1 text-slate-500 hover:text-rose-400"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* ALORS (Actions séquentielles) */}
        <div className="space-y-2.5 rounded-xl border border-slate-800 bg-slate-950/50 p-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="text-[11px] font-semibold uppercase tracking-wide text-emerald-400">
              3. Alors (Actions séquentielles)
            </p>
            <div className="flex flex-wrap items-center gap-1">
              <Button
                variant="ghost"
                size="sm"
                leftIcon={<Plus className="h-3 w-3" />}
                onClick={() => addAction("entity_set")}
              >
                Appareil
              </Button>
              <Button
                variant="ghost"
                size="sm"
                leftIcon={<Plus className="h-3 w-3" />}
                onClick={() => addAction("group_set")}
                disabled={portableConfig.groups.length === 0}
              >
                Groupe
              </Button>
              <Button
                variant="ghost"
                size="sm"
                leftIcon={<Plus className="h-3 w-3" />}
                onClick={() => addAction("run_scene")}
                disabled={portableConfig.scenes.length === 0}
              >
                Scène
              </Button>
              <Button
                variant="ghost"
                size="sm"
                leftIcon={<Play className="h-3 w-3" />}
                onClick={() => addAction("wait")}
              >
                Pause
              </Button>
            </div>
          </div>

          <div className="space-y-2">
            {actions.map((action, idx) => (
              <div
                key={idx}
                className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-slate-800 bg-slate-900/70 p-2"
              >
                {action.kind === "entity_set" && (
                  <div className="flex flex-1 flex-wrap items-center gap-2">
                    <select
                      value={action.targetId ?? ""}
                      onChange={(e) =>
                        setActions((prev) =>
                          prev.map((a, i) =>
                            i === idx ? { ...a, targetId: e.target.value } : a,
                          ),
                        )
                      }
                      className="min-w-0 flex-1 rounded border border-slate-700 bg-slate-950 px-2 py-1 text-xs text-slate-100"
                    >
                      <option value="">Appareil…</option>
                      {toggleableEntities.map((ent) => (
                        <option key={ent.entity_id} value={ent.entity_id}>
                          {getEntityName(ent)}
                        </option>
                      ))}
                    </select>
                    <select
                      value={action.state ?? "on"}
                      onChange={(e) =>
                        setActions((prev) =>
                          prev.map((a, i) =>
                            i === idx ? { ...a, state: e.target.value } : a,
                          ),
                        )
                      }
                      className="rounded border border-slate-700 bg-slate-950 px-2 py-1 text-xs text-slate-100"
                    >
                      <option value="on">Allumer</option>
                      <option value="off">Éteindre</option>
                    </select>
                  </div>
                )}

                {action.kind === "group_set" && (
                  <div className="flex flex-1 flex-wrap items-center gap-2">
                    <select
                      value={action.targetId ?? ""}
                      onChange={(e) =>
                        setActions((prev) =>
                          prev.map((a, i) =>
                            i === idx ? { ...a, targetId: e.target.value } : a,
                          ),
                        )
                      }
                      className="min-w-0 flex-1 rounded border border-slate-700 bg-slate-950 px-2 py-1 text-xs text-slate-100"
                    >
                      <option value="">Groupe…</option>
                      {portableConfig.groups.map((grp) => (
                        <option key={grp.id} value={grp.id}>
                          {grp.name}
                        </option>
                      ))}
                    </select>
                    <select
                      value={action.state ?? "off"}
                      onChange={(e) =>
                        setActions((prev) =>
                          prev.map((a, i) =>
                            i === idx ? { ...a, state: e.target.value } : a,
                          ),
                        )
                      }
                      className="rounded border border-slate-700 bg-slate-950 px-2 py-1 text-xs text-slate-100"
                    >
                      <option value="on">Allumer</option>
                      <option value="off">Éteindre</option>
                    </select>
                  </div>
                )}

                {action.kind === "run_scene" && (
                  <select
                    value={action.targetId ?? ""}
                    onChange={(e) =>
                      setActions((prev) =>
                        prev.map((a, i) =>
                          i === idx ? { ...a, targetId: e.target.value } : a,
                        ),
                      )
                    }
                    className="min-w-0 flex-1 rounded border border-slate-700 bg-slate-950 px-2 py-1 text-xs text-slate-100"
                  >
                    <option value="">Scène…</option>
                    {portableConfig.scenes.map((scene) => (
                      <option key={scene.id} value={scene.id}>
                        Scène : {scene.name}
                      </option>
                    ))}
                  </select>
                )}

                {action.kind === "wait" && (
                  <div className="flex items-center gap-2 text-xs text-slate-300">
                    <span>Attendre</span>
                    <input
                      type="number"
                      min={1}
                      max={3600}
                      value={action.delaySeconds ?? 5}
                      onChange={(e) =>
                        setActions((prev) =>
                          prev.map((a, i) =>
                            i === idx
                              ? {
                                  ...a,
                                  delaySeconds: Math.max(
                                    1,
                                    Math.min(3600, Number(e.target.value) || 1),
                                  ),
                                }
                              : a,
                          ),
                        )
                      }
                      className="w-20 rounded border border-slate-700 bg-slate-950 px-2 py-1 text-xs text-slate-100"
                    />
                    <span>seconde(s)</span>
                  </div>
                )}

                <button
                  type="button"
                  onClick={() =>
                    setActions((prev) => prev.filter((_, i) => i !== idx))
                  }
                  aria-label="Supprimer cette action"
                  className="cursor-pointer rounded p-1 text-slate-500 hover:text-rose-400"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              </div>
            ))}
          </div>
        </div>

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
