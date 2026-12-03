import { useMemo, useState } from "react";
import {
  CheckCircle2,
  FlaskConical,
  Play,
  ShieldAlert,
  Terminal,
} from "lucide-react";
import { useAppStore } from "../../stores/appStore";
import { useEntitiesMap } from "../../stores/entityStore";
import {
  simulateAutomationDryRun,
  type DryRunReport,
  type DryRunTriggerKind,
} from "../../utils/dryRunSimulator";
import { getEntityName } from "../../utils/haEntities";
import { Button } from "../ui/Button";
import { Card } from "../ui/Card";
import { StatusBadge } from "../ui/StatusBadge";

const PC_EVENT_OPTIONS = [
  { value: "session_locked", label: "Session verrouillée (Win+L)" },
  { value: "session_unlocked", label: "Session déverrouillée" },
  { value: "idle_start", label: "PC inactif" },
  { value: "idle_end", label: "Activité PC reprise" },
  { value: "on_air_start", label: "Réunion On-Air démarrée" },
  { value: "on_air_end", label: "Réunion On-Air terminée" },
  { value: "fullscreen_start", label: "Entrée plein écran" },
  { value: "fullscreen_end", label: "Sortie plein écran" },
];

export function DryRunSimulatorCard() {
  const { portableConfig } = useAppStore();
  const entities = useEntitiesMap();

  const entityOptions = useMemo(
    () =>
      Object.values(entities).sort((a, b) =>
        getEntityName(a).localeCompare(getEntityName(b), "fr"),
      ),
    [entities],
  );

  const [triggerKind, setTriggerKind] = useState<DryRunTriggerKind>("pc_event");
  const [simulatedTime, setSimulatedTime] = useState("23:30");
  const [pcEvent, setPcEvent] = useState("session_locked");
  const [entityId, setEntityId] = useState("");
  const [entityNewState, setEntityNewState] = useState("on");
  const [report, setReport] = useState<DryRunReport | null>(null);

  const effectiveEntityId = entityId || entityOptions[0]?.entity_id || "";

  function handleRunDryRun() {
    const result = simulateAutomationDryRun(
      {
        triggerKind,
        simulatedTime,
        pcEvent: triggerKind === "pc_event" ? pcEvent : undefined,
        entityId: triggerKind === "entity_state" ? effectiveEntityId : undefined,
        entityNewState:
          triggerKind === "entity_state" ? entityNewState : undefined,
      },
      portableConfig,
      entities,
    );
    setReport(result);
  }

  const relevantResults = report
    ? report.results.filter((r) => r.status !== "not_matched")
    : [];

  return (
    <Card
      title="Test à blanc (« Dry-Run ») des règles"
      subtitle="Simulez un événement (ex. « Il est 23h30 et le PC se verrouille ») pour prévisualiser exactement les commandes qui seraient envoyées, sans aucune exécution réelle."
      action={
        <StatusBadge tone="info">
          <FlaskConical className="mr-1 inline h-3 w-3" />
          Sans effet réel
        </StatusBadge>
      }
    >
      <div className="flex flex-col gap-4">
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <label className="flex flex-col gap-1 text-xs text-slate-300">
            <span className="font-medium text-slate-400">Type d&apos;événement</span>
            <select
              value={triggerKind}
              onChange={(e) =>
                setTriggerKind(e.target.value as DryRunTriggerKind)
              }
              className="h-9 rounded-xl border border-slate-700/80 bg-slate-950/80 px-2.5 text-xs text-slate-100 outline-none focus:border-sky-500"
            >
              <option value="pc_event">Événement PC Windows</option>
              <option value="time">Horaire (HH:MM)</option>
              <option value="entity_state">État d&apos;un appareil</option>
              <option value="app_start">Démarrage d&apos;Aether</option>
            </select>
          </label>

          <label className="flex flex-col gap-1 text-xs text-slate-300">
            <span className="font-medium text-slate-400">Heure simulée</span>
            <input
              type="time"
              value={simulatedTime}
              onChange={(e) => setSimulatedTime(e.target.value)}
              className="h-9 rounded-xl border border-slate-700/80 bg-slate-950/80 px-2.5 font-mono text-xs text-slate-100 outline-none focus:border-sky-500"
            />
          </label>

          {triggerKind === "pc_event" && (
            <label className="flex flex-col gap-1 text-xs text-slate-300 sm:col-span-2">
              <span className="font-medium text-slate-400">Événement PC</span>
              <select
                value={pcEvent}
                onChange={(e) => setPcEvent(e.target.value)}
                className="h-9 rounded-xl border border-slate-700/80 bg-slate-950/80 px-2.5 text-xs text-slate-100 outline-none focus:border-sky-500"
              >
                {PC_EVENT_OPTIONS.map((opt) => (
                  <option key={opt.value} value={opt.value}>
                    {opt.label}
                  </option>
                ))}
              </select>
            </label>
          )}

          {triggerKind === "entity_state" && (
            <>
              <label className="flex flex-col gap-1 text-xs text-slate-300">
                <span className="font-medium text-slate-400">Appareil</span>
                <select
                  value={effectiveEntityId}
                  onChange={(e) => setEntityId(e.target.value)}
                  className="h-9 rounded-xl border border-slate-700/80 bg-slate-950/80 px-2.5 text-xs text-slate-100 outline-none focus:border-sky-500"
                >
                  {entityOptions.length === 0 ? (
                    <option value="">Aucune entité synchronisée</option>
                  ) : (
                    entityOptions.map((ent) => (
                      <option key={ent.entity_id} value={ent.entity_id}>
                        {getEntityName(ent)} ({ent.entity_id})
                      </option>
                    ))
                  )}
                </select>
              </label>

              <label className="flex flex-col gap-1 text-xs text-slate-300">
                <span className="font-medium text-slate-400">Nouvel état</span>
                <input
                  type="text"
                  value={entityNewState}
                  onChange={(e) => setEntityNewState(e.target.value)}
                  placeholder="on / off / playing..."
                  className="h-9 rounded-xl border border-slate-700/80 bg-slate-950/80 px-2.5 font-mono text-xs text-slate-100 outline-none focus:border-sky-500"
                />
              </label>
            </>
          )}
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2">
          <Button
            variant="primary"
            size="sm"
            onClick={handleRunDryRun}
            leftIcon={<Play className="h-3.5 w-3.5" />}
          >
            Lancer la simulation (Dry-Run)
          </Button>

          {report && (
            <div className="flex flex-wrap items-center gap-2 text-xs">
              <StatusBadge tone="success">
                {report.triggeredCount} déclenchée(s)
              </StatusBadge>
              {report.blockedCount > 0 && (
                <StatusBadge tone="warning">
                  {report.blockedCount} bloquée(s)
                </StatusBadge>
              )}
              <StatusBadge tone="neutral">
                {report.totalPlannedCommands} commande(s) prévue(s)
              </StatusBadge>
            </div>
          )}
        </div>

        {report && (
          <div className="flex flex-col gap-2.5 rounded-xl border border-slate-800 bg-slate-950/60 p-3.5">
            <div className="flex items-center justify-between gap-2 border-b border-slate-800/80 pb-2 text-xs">
              <span className="font-medium text-slate-200">
                Scénario : {report.scenarioSummary}
              </span>
              <span className="text-[11px] text-slate-400">
                Simulation locale uniquement
              </span>
            </div>

            {relevantResults.length === 0 ? (
              <p className="py-2 text-xs text-slate-400">
                Aucune règle d&apos;automatisation ni règle PC ne correspond à ce
                scénario.
              </p>
            ) : (
              <div className="flex flex-col gap-2.5">
                {relevantResults.map((res) => (
                  <div
                    key={`${res.source}-${res.ruleId}`}
                    className="rounded-xl border border-slate-800/90 bg-slate-900/70 p-3"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-2 text-xs font-semibold text-slate-100">
                        {res.status === "triggered" ? (
                          <CheckCircle2 className="h-4 w-4 text-emerald-400" />
                        ) : (
                          <ShieldAlert className="h-4 w-4 text-amber-400" />
                        )}
                        <span>{res.ruleName}</span>
                        <span className="rounded-md bg-slate-800 px-1.5 py-0.5 text-[10px] font-normal text-slate-400">
                          {res.source === "pc_context" ? "Pont PC" : "Logique"}
                        </span>
                      </div>
                      <span className="text-[11px] text-slate-400">
                        {res.reason}
                      </span>
                    </div>

                    {res.commands.length > 0 && (
                      <ul className="mt-2 space-y-1.5 border-t border-slate-800/70 pt-2">
                        {res.commands.map((cmd, idx) => (
                          <li
                            key={`${cmd.targetEntityId}-${idx}`}
                            className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-slate-950/70 px-2.5 py-1.5 text-[11px]"
                          >
                            <span className="flex items-center gap-1.5 text-slate-200">
                              <Terminal className="h-3 w-3 text-sky-400" />
                              <code className="font-mono text-sky-300">
                                {cmd.domain}.{cmd.service}
                              </code>
                              <span className="text-slate-400">→</span>
                              <span>{cmd.targetLabel}</span>
                            </span>
                            <code className="font-mono text-[10px] text-slate-500">
                              {JSON.stringify(cmd.params)}
                            </code>
                          </li>
                        ))}
                      </ul>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>
        )}
      </div>
    </Card>
  );
}
