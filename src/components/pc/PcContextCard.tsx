import { useMemo, useState } from "react";
import {
  Activity,
  Camera,
  Clock,
  Layers,
  Lightbulb,
  Lock,
  Maximize2,
  Mic,
  Monitor,
  Pencil,
  Plus,
  RotateCcw,
  Sparkles,
  Trash2,
} from "lucide-react";
import { DEFAULT_PC_CONTEXT_CONFIG } from "../../services/pcContextService";
import { useAppStore } from "../../stores/appStore";
import { useEntitiesMap } from "../../stores/entityStore";
import { useUiStore } from "../../stores/uiStore";
import type { PcContextRule, PcContextTrigger } from "../../types/config";
import { getEntityName } from "../../utils/haEntities";
import { Button } from "../ui/Button";
import { Card } from "../ui/Card";
import { Modal } from "../ui/Modal";
import { StatusBadge } from "../ui/StatusBadge";
import { Switch } from "../ui/Switch";
import { PcRuleEditorModal } from "./PcRuleEditorModal";

const TRIGGER_LABELS: Record<
  PcContextTrigger,
  { label: string; icon: typeof Lock }
> = {
  on_air: { label: "Réunion / On-Air", icon: Mic },
  session_locked: { label: "Session verrouillée", icon: Lock },
  idle: { label: "Inactivité PC", icon: Clock },
  fullscreen: { label: "Plein écran", icon: Maximize2 },
  app_active: { label: "Application active", icon: Monitor },
};

function formatIdleDuration(seconds: number): string {
  if (seconds < 60) return `${seconds} s`;
  const mins = Math.floor(seconds / 60);
  if (mins < 60) return `${mins} min`;
  const hrs = Math.floor(mins / 60);
  return `${hrs} h ${mins % 60} min`;
}

export function PcContextCard() {
  const { searchQuery } = useUiStore();
  const entities = useEntitiesMap();
  const {
    portableConfig,
    pcContext,
    pcContextActivity,
    updatePcContextSettings,
    savePcContextRule,
    deletePcContextRule,
    togglePcContextRule,
  } = useAppStore();

  const pcConfig = portableConfig.pcContext ?? DEFAULT_PC_CONTEXT_CONFIG;
  const query = searchQuery.trim().toLowerCase();

  const [editorOpen, setEditorOpen] = useState(false);
  const [editingRule, setEditingRule] = useState<PcContextRule | null>(null);
  const [presetDraft, setPresetDraft] = useState<Partial<PcContextRule> | null>(
    null,
  );
  const [deletingRule, setDeletingRule] = useState<PcContextRule | null>(null);

  const filteredRules = useMemo(() => {
    return pcConfig.rules.filter((rule) => {
      if (!query) return true;
      return (
        rule.name.toLowerCase().includes(query) ||
        rule.trigger.toLowerCase().includes(query) ||
        (rule.processFilter ?? "").toLowerCase().includes(query) ||
        rule.targetId.toLowerCase().includes(query)
      );
    });
  }, [pcConfig.rules, query]);

  const resolveTargetName = (rule: PcContextRule): string => {
    if (rule.targetType === "entity") {
      const ent = entities[rule.targetId];
      return ent ? getEntityName(ent) : rule.targetId;
    }
    if (rule.targetType === "group") {
      return (
        portableConfig.groups.find((g) => g.id === rule.targetId)?.name ??
        rule.targetId
      );
    }
    return (
      portableConfig.scenes.find((s) => s.id === rule.targetId)?.name ??
      rule.targetId
    );
  };

  const openPreset = (draft: Partial<PcContextRule>) => {
    setEditingRule(null);
    setPresetDraft(draft);
    setEditorOpen(true);
  };

  const openCreate = () => {
    setEditingRule(null);
    setPresetDraft(null);
    setEditorOpen(true);
  };

  const openEdit = (rule: PcContextRule) => {
    setPresetDraft(null);
    setEditingRule(rule);
    setEditorOpen(true);
  };

  const handleConfirmDelete = async () => {
    if (!deletingRule) return;
    await deletePcContextRule(deletingRule.id);
    setDeletingRule(null);
  };

  return (
    <Card
      title="Pont contextuel PC Windows ↔ Domotique"
      subtitle="Transformez votre PC en capteur domotique natif : verrouillage Win+L, inactivité, réunion On-Air (micro/caméra) et plein écran."
      action={
        <div className="flex flex-wrap items-center gap-3">
          <div className="flex items-center gap-2">
            <span className="text-xs text-slate-400">Pont actif</span>
            <Switch
              checked={pcConfig.enabled}
              onChange={(checked) =>
                void updatePcContextSettings({ enabled: checked })
              }
              aria-label="Activer le pont contextuel PC"
            />
          </div>
          <Button variant="primary" size="sm" onClick={openCreate}>
            <Plus className="h-4 w-4" />
            Nouvelle règle PC
          </Button>
        </div>
      }
    >
      <div className="space-y-5">
        {/* Télémétrie temps réel Windows */}
        <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 xl:grid-cols-4">
          <div className="rounded-xl border border-slate-800 bg-slate-950/60 p-3">
            <div className="flex items-center justify-between">
              <span className="flex items-center gap-1.5 text-xs text-slate-400">
                <Lock className="h-3.5 w-3.5 text-sky-400" />
                Session Windows
              </span>
              <StatusBadge
                tone={pcContext.sessionLocked ? "warning" : "success"}
                dot
              >
                {pcContext.sessionLocked ? "Verrouillée" : "Active"}
              </StatusBadge>
            </div>
            <p className="mt-1.5 text-[11px] text-slate-500">
              Détection native <code className="text-slate-300">Win+L</code>
            </p>
          </div>

          <div className="rounded-xl border border-slate-800 bg-slate-950/60 p-3">
            <div className="flex items-center justify-between">
              <span className="flex items-center gap-1.5 text-xs text-slate-400">
                <Clock className="h-3.5 w-3.5 text-amber-400" />
                Inactivité
              </span>
              <StatusBadge tone={pcContext.isIdle ? "warning" : "neutral"} dot>
                {pcContext.isIdle
                  ? `Inactif (${formatIdleDuration(pcContext.idleSeconds)})`
                  : `Actif (${formatIdleDuration(pcContext.idleSeconds)})`}
              </StatusBadge>
            </div>
            <div className="mt-1.5 flex items-center justify-between gap-2 text-[11px] text-slate-500">
              <span>Seuil :</span>
              <select
                value={pcConfig.idleThresholdMinutes}
                onChange={(e) =>
                  void updatePcContextSettings({
                    idleThresholdMinutes: Number(e.target.value),
                  })
                }
                aria-label="Seuil d'inactivité en minutes"
                className="rounded-md border border-slate-700 bg-slate-900 px-1.5 py-0.5 text-[11px] text-slate-200 focus:border-sky-500 focus:outline-none"
              >
                {[1, 2, 3, 5, 10, 15, 30, 60].map((m) => (
                  <option key={m} value={m}>
                    {m} min
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="rounded-xl border border-slate-800 bg-slate-950/60 p-3">
            <div className="flex items-center justify-between">
              <span className="flex items-center gap-1.5 text-xs text-slate-400">
                {pcContext.cameraInUse ? (
                  <Camera className="h-3.5 w-3.5 text-rose-400" />
                ) : (
                  <Mic className="h-3.5 w-3.5 text-rose-400" />
                )}
                Réunion / On-Air
              </span>
              <StatusBadge tone={pcContext.onAir ? "danger" : "neutral"} dot>
                {pcContext.onAir ? "ON-AIR" : "Libre"}
              </StatusBadge>
            </div>
            <p className="mt-1.5 truncate text-[11px] text-slate-500">
              {pcContext.onAir && pcContext.onAirApps.length > 0
                ? pcContext.onAirApps.join(", ")
                : "Micro & webcam inactifs"}
            </p>
          </div>

          <div className="rounded-xl border border-slate-800 bg-slate-950/60 p-3">
            <div className="flex items-center justify-between">
              <span className="flex items-center gap-1.5 text-xs text-slate-400">
                <Maximize2 className="h-3.5 w-3.5 text-violet-400" />
                Premier plan
              </span>
              <StatusBadge
                tone={pcContext.isFullscreen ? "info" : "neutral"}
                dot
              >
                {pcContext.isFullscreen ? "Plein écran" : "Fenêtré"}
              </StatusBadge>
            </div>
            <p className="mt-1.5 truncate font-mono text-[11px] text-slate-400">
              {pcContext.foregroundProcess ?? "—"}
            </p>
          </div>
        </div>

        {/* Liste des règles contextuelles ou modèles rapides */}
        {filteredRules.length === 0 ? (
          <div className="rounded-xl border border-dashed border-slate-800 bg-slate-950/40 p-5">
            <p className="text-center text-sm font-medium text-slate-200">
              {query
                ? `Aucune règle PC ne correspond à « ${searchQuery} »`
                : "Créez votre première règle contextuelle en un clic"}
            </p>
            {!query && (
              <div className="mt-4 grid grid-cols-1 gap-2.5 md:grid-cols-3">
                <button
                  type="button"
                  onClick={() =>
                    openPreset({
                      name: "Voyant On-Air rouge en réunion",
                      trigger: "on_air",
                      actionState: "on",
                      brightness: 255,
                      rgbColor: [255, 24, 24],
                      restoreOnEnd: true,
                    })
                  }
                  className="rounded-xl border border-slate-800 bg-slate-900/70 p-3 text-left transition hover:border-rose-500/40 hover:bg-rose-500/5"
                >
                  <div className="flex items-center gap-2 text-xs font-semibold text-rose-300">
                    <Mic className="h-3.5 w-3.5" />
                    Voyant « On-Air »
                  </div>
                  <p className="mt-1 text-[11px] text-slate-400">
                    Passe une lampe en rouge dès que micro/caméra s&apos;active, puis restaure l&apos;état exact.
                  </p>
                </button>

                <button
                  type="button"
                  onClick={() =>
                    openPreset({
                      name: "Extinction bureau au verrouillage",
                      trigger: "session_locked",
                      actionState: "off",
                      restoreOnEnd: true,
                    })
                  }
                  className="rounded-xl border border-slate-800 bg-slate-900/70 p-3 text-left transition hover:border-sky-500/40 hover:bg-sky-500/5"
                >
                  <div className="flex items-center gap-2 text-xs font-semibold text-sky-300">
                    <Lock className="h-3.5 w-3.5" />
                    Absence Win+L
                  </div>
                  <p className="mt-1 text-[11px] text-slate-400">
                    Éteint vos lumières au verrouillage Windows et les rallume automatiquement au retour.
                  </p>
                </button>

                <button
                  type="button"
                  onClick={() =>
                    openPreset({
                      name: "Ambiance Gaming / Plein écran",
                      trigger: "fullscreen",
                      actionState: "on",
                      brightness: 115,
                      rgbColor: [168, 85, 247],
                      restoreOnEnd: true,
                    })
                  }
                  className="rounded-xl border border-slate-800 bg-slate-900/70 p-3 text-left transition hover:border-violet-500/40 hover:bg-violet-500/5"
                >
                  <div className="flex items-center gap-2 text-xs font-semibold text-violet-300">
                    <Maximize2 className="h-3.5 w-3.5" />
                    Plein écran / Jeu
                  </div>
                  <p className="mt-1 text-[11px] text-slate-400">
                    Tamise l&apos;ambiance lumineuse lorsqu&apos;un jeu ou une vidéo passe en plein écran.
                  </p>
                </button>
              </div>
            )}
          </div>
        ) : (
          <ul className="space-y-2.5">
            {filteredRules.map((rule) => {
              const triggerMeta = TRIGGER_LABELS[rule.trigger];
              const TriggerIcon = triggerMeta.icon;
              const TargetIcon =
                rule.targetType === "entity"
                  ? Lightbulb
                  : rule.targetType === "group"
                    ? Layers
                    : Sparkles;
              const targetName = resolveTargetName(rule);

              return (
                <li
                  key={rule.id}
                  className={`flex flex-wrap items-center justify-between gap-4 rounded-xl border px-4 py-3 transition ${
                    rule.enabled && pcConfig.enabled
                      ? "border-slate-800 bg-slate-950/60"
                      : "border-slate-800/60 bg-slate-950/30 opacity-70"
                  }`}
                >
                  <div className="flex min-w-0 items-center gap-3">
                    <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-slate-800/80 text-sky-400">
                      <TriggerIcon className="h-4 w-4" />
                    </div>
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <p className="truncate text-sm font-medium text-slate-100">
                          {rule.name}
                        </p>
                        <StatusBadge tone="info">
                          {triggerMeta.label}
                          {rule.processFilter ? ` (${rule.processFilter})` : ""}
                        </StatusBadge>
                        {rule.restoreOnEnd && (
                          <StatusBadge tone="neutral">
                            <span className="inline-flex items-center gap-1">
                              <RotateCcw className="h-3 w-3" />
                              Snapshot
                            </span>
                          </StatusBadge>
                        )}
                      </div>
                      <p className="mt-1 flex flex-wrap items-center gap-1.5 text-xs text-slate-400">
                        <TargetIcon className="h-3.5 w-3.5 text-slate-500" />
                        <span className="font-medium text-slate-200">
                          {targetName}
                        </span>
                        <span>→</span>
                        <span
                          className={
                            rule.actionState === "on"
                              ? "text-emerald-300"
                              : "text-slate-300"
                          }
                        >
                          {rule.targetType === "scene"
                            ? "Lancer la scène"
                            : rule.actionState === "on"
                              ? "Allumer"
                              : "Éteindre"}
                        </span>
                        {rule.rgbColor && (
                          <span
                            className="inline-block h-3 w-3 rounded-full border border-white/20"
                            style={{
                              backgroundColor: `rgb(${rule.rgbColor[0]}, ${rule.rgbColor[1]}, ${rule.rgbColor[2]})`,
                            }}
                            title={`RGB(${rule.rgbColor.join(", ")})`}
                          />
                        )}
                      </p>
                    </div>
                  </div>

                  <div className="flex items-center gap-2">
                    <Switch
                      checked={rule.enabled}
                      onChange={(checked) =>
                        void togglePcContextRule(rule.id, checked)
                      }
                      aria-label={`Activer ou désactiver ${rule.name}`}
                    />
                    <Button
                      variant="ghost"
                      size="sm"
                      onClick={() => openEdit(rule)}
                      title="Modifier la règle"
                      aria-label={`Modifier ${rule.name}`}
                    >
                      <Pencil className="h-3.5 w-3.5" />
                    </Button>
                    <Button
                      variant="ghost"
                      size="sm"
                      onClick={() => setDeletingRule(rule)}
                      title="Supprimer la règle"
                      aria-label={`Supprimer ${rule.name}`}
                      className="text-slate-400 hover:text-rose-400"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </Button>
                  </div>
                </li>
              );
            })}
          </ul>
        )}

        {/* Journal des derniers déclenchements */}
        {pcContextActivity.length > 0 && (
          <div className="rounded-xl border border-slate-800/80 bg-slate-950/40 px-3.5 py-2.5">
            <p className="mb-1.5 flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wide text-slate-400">
              <Activity className="h-3.5 w-3.5 text-sky-400" />
              Activité récente du pont PC
            </p>
            <ul className="space-y-1">
              {pcContextActivity.slice(0, 4).map((entry) => (
                <li
                  key={entry.id}
                  className="flex items-center justify-between gap-2 text-xs text-slate-300"
                >
                  <span className="truncate">
                    <strong className="font-medium text-slate-100">
                      {entry.ruleName}
                    </strong>{" "}
                    — {entry.summary}
                  </span>
                  <span className="shrink-0 font-mono text-[10px] text-slate-500">
                    {entry.timestamp}
                  </span>
                </li>
              ))}
            </ul>
          </div>
        )}
      </div>

      <PcRuleEditorModal
        open={editorOpen}
        editingRule={editingRule}
        presetDraft={presetDraft}
        onClose={() => setEditorOpen(false)}
        onSave={savePcContextRule}
      />

      <Modal
        open={Boolean(deletingRule)}
        onClose={() => setDeletingRule(null)}
        title="Supprimer cette règle PC ?"
        subtitle={
          deletingRule
            ? `La règle « ${deletingRule.name} » ne sera plus déclenchée.`
            : undefined
        }
        footer={
          <>
            <Button variant="ghost" onClick={() => setDeletingRule(null)}>
              Annuler
            </Button>
            <Button
              variant="danger"
              onClick={() => void handleConfirmDelete()}
            >
              Supprimer
            </Button>
          </>
        }
      >
        <p className="text-xs text-slate-400">
          Cette suppression n&apos;affecte pas vos appareils ni vos groupes.
        </p>
      </Modal>
    </Card>
  );
}
