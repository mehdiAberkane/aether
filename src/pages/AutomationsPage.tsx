import { useState } from "react";
import {
  Activity,
  Clock,
  Monitor,
  Pencil,
  Play,
  Plus,
  Power,
  Sparkles,
  Trash2,
  Zap,
} from "lucide-react";
import { AmbilightCard } from "../components/automations/AmbilightCard";
import { AutomationEditorModal } from "../components/automations/AutomationEditorModal";
import { CircadianCard } from "../components/automations/CircadianCard";
import { DryRunSimulatorCard } from "../components/automations/DryRunSimulatorCard";
import {
  SceneEditorModal,
  getSceneIconComponent,
} from "../components/automations/SceneEditorModal";
import { PcContextCard } from "../components/pc/PcContextCard";
import { Button } from "../components/ui/Button";
import { Card } from "../components/ui/Card";
import { Modal } from "../components/ui/Modal";
import { StatusBadge } from "../components/ui/StatusBadge";
import { Switch } from "../components/ui/Switch";
import { useAppStore } from "../stores/appStore";
import { useUiStore } from "../stores/uiStore";
import type { AutomationRule, Scene } from "../types/config";

function describeTrigger(rule: AutomationRule): string {
  switch (rule.trigger.kind) {
    case "time":
      return `Horaire : ${rule.trigger.time ?? "—"}`;
    case "entity_state":
      return `État : ${rule.trigger.entityId ?? "—"} → ${rule.trigger.toState || "*"}`;
    case "app_start":
      return "Démarrage d'Aether";
    case "pc_event":
      return `PC : ${rule.trigger.event ?? "—"}`;
  }
}

function getTriggerIcon(kind: AutomationRule["trigger"]["kind"]) {
  switch (kind) {
    case "time":
      return Clock;
    case "entity_state":
      return Zap;
    case "app_start":
      return Power;
    case "pc_event":
      return Monitor;
  }
}

export function AutomationsPage() {
  const { searchQuery } = useUiStore();
  const {
    portableConfig,
    saveScene,
    deleteScene,
    runScene,
    saveAutomation,
    deleteAutomation,
    toggleAutomationEnabled,
    runAutomationRule,
    automationLogs,
  } = useAppStore();

  const [sceneModalOpen, setSceneModalOpen] = useState(false);
  const [editingScene, setEditingScene] = useState<Scene | null>(null);
  const [deletingScene, setDeletingScene] = useState<Scene | null>(null);

  const [autoModalOpen, setAutoModalOpen] = useState(false);
  const [editingRule, setEditingRule] = useState<AutomationRule | null>(null);
  const [deletingRule, setDeletingRule] = useState<AutomationRule | null>(null);

  const query = searchQuery.trim().toLowerCase();

  const scenes = portableConfig.scenes.filter((s) =>
    query ? s.name.toLowerCase().includes(query) : true,
  );
  const automations = portableConfig.automations.filter((a) =>
    query
      ? a.name.toLowerCase().includes(query) ||
        a.trigger.kind.toLowerCase().includes(query)
      : true,
  );

  return (
    <div className="space-y-6">
      <PcContextCard />

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        {/* SCÈNES D'AMBIANCE */}
        <Card
          title="Scènes d'ambiance"
          subtitle="Capturez l'état de vos appareils et activez une ambiance en un clic."
          action={
            <div className="flex items-center gap-2">
              <StatusBadge tone="info">{scenes.length}</StatusBadge>
              <Button
                variant="primary"
                size="sm"
                leftIcon={<Plus className="h-3.5 w-3.5" />}
                onClick={() => {
                  setEditingScene(null);
                  setSceneModalOpen(true);
                }}
              >
                Nouvelle scène
              </Button>
            </div>
          }
        >
          {scenes.length === 0 ? (
            <div className="flex flex-col items-center justify-center rounded-xl border border-dashed border-slate-800 bg-slate-950/40 px-6 py-10 text-center">
              <Sparkles className="h-6 w-6 text-violet-400" />
              <p className="mt-3 text-sm font-medium text-slate-200">
                {query
                  ? `Aucune scène ne correspond à « ${searchQuery} »`
                  : "Aucune scène enregistrée"}
              </p>
              <p className="mt-1 text-xs text-slate-400">
                Capturez l&apos;état actuel de vos lumières et prises pour les restaurer en 1 clic.
              </p>
              {!query && (
                <Button
                  variant="primary"
                  size="sm"
                  className="mt-4"
                  leftIcon={<Plus className="h-3.5 w-3.5" />}
                  onClick={() => {
                    setEditingScene(null);
                    setSceneModalOpen(true);
                  }}
                >
                  Créer une scène
                </Button>
              )}
            </div>
          ) : (
            <ul className="space-y-2.5">
              {scenes.map((scene) => {
                const Icon = getSceneIconComponent(scene.icon);
                return (
                  <li
                    key={scene.id}
                    className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-800 bg-slate-950/60 px-3.5 py-3"
                  >
                    <div className="flex min-w-0 items-center gap-3">
                      <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-violet-500/15 text-violet-300">
                        <Icon className="h-4 w-4" />
                      </div>
                      <div className="min-w-0">
                        <p className="truncate text-sm font-medium text-slate-100">
                          {scene.name}
                        </p>
                        <p className="text-xs text-slate-400">
                          {scene.actions.length} appareil(s) mémorisé(s)
                        </p>
                      </div>
                    </div>

                    <div className="flex items-center gap-1.5">
                      <Button
                        variant="secondary"
                        size="sm"
                        leftIcon={<Play className="h-3.5 w-3.5 text-sky-400" />}
                        onClick={() => void runScene(scene.id)}
                      >
                        Activer
                      </Button>
                      <Button
                        variant="ghost"
                        size="sm"
                        onClick={() => {
                          setEditingScene(scene);
                          setSceneModalOpen(true);
                        }}
                        aria-label={`Modifier ${scene.name}`}
                      >
                        <Pencil className="h-3.5 w-3.5" />
                      </Button>
                      <Button
                        variant="ghost"
                        size="sm"
                        onClick={() => setDeletingScene(scene)}
                        aria-label={`Supprimer ${scene.name}`}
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
        </Card>

        {/* LOGIQUES & AUTOMATISATIONS */}
        <Card
          title="Logiques & Automatisations"
          subtitle="Règles visuelles Quand / Si / Alors basées sur l'heure, vos appareils ou Windows."
          action={
            <div className="flex items-center gap-2">
              <StatusBadge tone="info">{automations.length}</StatusBadge>
              <Button
                variant="primary"
                size="sm"
                leftIcon={<Plus className="h-3.5 w-3.5" />}
                onClick={() => {
                  setEditingRule(null);
                  setAutoModalOpen(true);
                }}
              >
                Nouvelle règle
              </Button>
            </div>
          }
        >
          {automations.length === 0 ? (
            <div className="flex flex-col items-center justify-center rounded-xl border border-dashed border-slate-800 bg-slate-950/40 px-6 py-10 text-center">
              <Zap className="h-6 w-6 text-amber-400" />
              <p className="mt-3 text-sm font-medium text-slate-200">
                {query
                  ? `Aucune règle ne correspond à « ${searchQuery} »`
                  : "Aucune règle configurée"}
              </p>
              <p className="mt-1 text-xs text-slate-400">
                Créez des déclencheurs horaires, d&apos;état ou liés à votre PC Windows.
              </p>
              {!query && (
                <Button
                  variant="primary"
                  size="sm"
                  className="mt-4"
                  leftIcon={<Plus className="h-3.5 w-3.5" />}
                  onClick={() => {
                    setEditingRule(null);
                    setAutoModalOpen(true);
                  }}
                >
                  Créer une règle
                </Button>
              )}
            </div>
          ) : (
            <ul className="space-y-2.5">
              {automations.map((rule) => {
                const TriggerIcon = getTriggerIcon(rule.trigger.kind);
                return (
                  <li
                    key={rule.id}
                    className={`flex flex-wrap items-center justify-between gap-3 rounded-xl border px-3.5 py-3 transition ${
                      rule.enabled
                        ? "border-slate-800 bg-slate-950/60"
                        : "border-slate-800/60 bg-slate-950/30 opacity-70"
                    }`}
                  >
                    <div className="flex min-w-0 items-center gap-3">
                      <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-amber-500/15 text-amber-300">
                        <TriggerIcon className="h-4 w-4" />
                      </div>
                      <div className="min-w-0">
                        <p className="truncate text-sm font-medium text-slate-100">
                          {rule.name}
                        </p>
                        <p className="truncate text-xs text-slate-400">
                          {describeTrigger(rule)} · {rule.actions.length} action(s)
                          {rule.conditions.length > 0
                            ? ` · ${rule.conditions.length} condition(s)`
                            : ""}
                        </p>
                      </div>
                    </div>

                    <div className="flex items-center gap-1.5">
                      <Switch
                        checked={rule.enabled}
                        onChange={(checked) =>
                          void toggleAutomationEnabled(rule.id, checked)
                        }
                        aria-label={`Activer ou désactiver ${rule.name}`}
                      />
                      <Button
                        variant="ghost"
                        size="sm"
                        onClick={() => void runAutomationRule(rule.id, true)}
                        title="Tester maintenant"
                        aria-label={`Tester ${rule.name}`}
                      >
                        <Play className="h-3.5 w-3.5 text-emerald-400" />
                      </Button>
                      <Button
                        variant="ghost"
                        size="sm"
                        onClick={() => {
                          setEditingRule(rule);
                          setAutoModalOpen(true);
                        }}
                        aria-label={`Modifier ${rule.name}`}
                      >
                        <Pencil className="h-3.5 w-3.5" />
                      </Button>
                      <Button
                        variant="ghost"
                        size="sm"
                        onClick={() => setDeletingRule(rule)}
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

          {automationLogs.length > 0 && (
            <div className="mt-4 rounded-xl border border-slate-800/80 bg-slate-950/40 px-3.5 py-2.5">
              <p className="mb-1.5 flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wide text-slate-400">
                <Activity className="h-3.5 w-3.5 text-amber-400" />
                Journal des dernières exécutions
              </p>
              <ul className="space-y-1">
                {automationLogs.slice(0, 6).map((log) => (
                  <li
                    key={log.id}
                    className="flex items-center justify-between gap-2 text-xs text-slate-300"
                  >
                    <span className="truncate">
                      <strong className="font-medium text-slate-100">
                        {log.ruleName}
                      </strong>{" "}
                      ({log.triggerLabel}) —{" "}
                      <span
                        className={
                          log.status === "success"
                            ? "text-emerald-300"
                            : log.status === "skipped"
                              ? "text-amber-300"
                              : "text-rose-300"
                        }
                      >
                        {log.detail}
                      </span>
                    </span>
                    <span className="shrink-0 font-mono text-[10px] text-slate-500">
                      {log.timestamp}
                    </span>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </Card>

        <CircadianCard />

        <AmbilightCard />

        <DryRunSimulatorCard />
      </div>

      <SceneEditorModal
        open={sceneModalOpen}
        editingScene={editingScene}
        onClose={() => setSceneModalOpen(false)}
        onSave={saveScene}
      />

      <AutomationEditorModal
        open={autoModalOpen}
        editingRule={editingRule}
        onClose={() => setAutoModalOpen(false)}
        onSave={saveAutomation}
      />

      <Modal
        open={Boolean(deletingScene)}
        onClose={() => setDeletingScene(null)}
        title="Supprimer cette scène ?"
        subtitle={
          deletingScene
            ? `La scène « ${deletingScene.name} » sera retirée ainsi que les raccourcis associés.`
            : undefined
        }
        footer={
          <>
            <Button variant="ghost" onClick={() => setDeletingScene(null)}>
              Annuler
            </Button>
            <Button
              variant="danger"
              onClick={() => {
                if (!deletingScene) return;
                void deleteScene(deletingScene.id);
                setDeletingScene(null);
              }}
            >
              Supprimer
            </Button>
          </>
        }
      >
        <p className="text-xs text-slate-400">
          Vos appareils ne seront pas modifiés.
        </p>
      </Modal>

      <Modal
        open={Boolean(deletingRule)}
        onClose={() => setDeletingRule(null)}
        title="Supprimer cette règle ?"
        subtitle={
          deletingRule
            ? `La règle « ${deletingRule.name} » ne sera plus exécutée.`
            : undefined
        }
        footer={
          <>
            <Button variant="ghost" onClick={() => setDeletingRule(null)}>
              Annuler
            </Button>
            <Button
              variant="danger"
              onClick={() => {
                if (!deletingRule) return;
                void deleteAutomation(deletingRule.id);
                setDeletingRule(null);
              }}
            >
              Supprimer
            </Button>
          </>
        }
      >
        <p className="text-xs text-slate-400">
          Cette suppression est définitive.
        </p>
      </Modal>
    </div>
  );
}
