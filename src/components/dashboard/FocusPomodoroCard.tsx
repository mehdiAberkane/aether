import { useMemo } from "react";
import {
  Check,
  Coffee,
  Lightbulb,
  Pause,
  Play,
  SkipForward,
  Square,
  Timer,
} from "lucide-react";
import { useAppStore } from "../../stores/appStore";
import { useEntitiesMap } from "../../stores/entityStore";
import {
  FOCUS_PRESETS,
  computePhaseProgressPercent,
  formatCountdown,
} from "../../utils/focusTimer";
import { getEntityDomain, getEntityName } from "../../utils/haEntities";
import { Button } from "../ui/Button";
import { Card } from "../ui/Card";
import { StatusBadge } from "../ui/StatusBadge";

export function FocusPomodoroCard() {
  const {
    focusSession,
    selectFocusPreset,
    updateFocusLights,
    startFocusSession,
    pauseFocusSession,
    resumeFocusSession,
    stopFocusSession,
    skipFocusPhase,
  } = useAppStore();
  const entities = useEntitiesMap();

  const lightEntities = useMemo(
    () =>
      Object.values(entities)
        .filter((e) => getEntityDomain(e.entity_id) === "light")
        .sort((a, b) => getEntityName(a).localeCompare(getEntityName(b), "fr")),
    [entities],
  );

  const totalPhaseSeconds =
    focusSession.phase === "break"
      ? focusSession.breakMinutes * 60
      : focusSession.focusMinutes * 60;
  const progressPct =
    focusSession.phase === "idle"
      ? 0
      : computePhaseProgressPercent(
          focusSession.remainingSeconds,
          totalPhaseSeconds,
        );

  function toggleTargetLight(entityId: string) {
    const exists = focusSession.targetLightIds.includes(entityId);
    const next = exists
      ? focusSession.targetLightIds.filter((id) => id !== entityId)
      : [...focusSession.targetLightIds, entityId];
    updateFocusLights(next, focusSession.indicatorLightId);
  }

  return (
    <Card
      title="Mode Focus / Pomodoro Domotique"
      subtitle="Lancez une session de concentration couplée à vos lampes (4800 K Focus + voyant « Occupé » + respiration lumineuse ambrée/émeraude en fin de session)."
      action={
        <div className="flex items-center gap-2">
          {focusSession.completedCycles > 0 && (
            <StatusBadge tone="neutral">
              {focusSession.completedCycles} cycle(s)
            </StatusBadge>
          )}
          <StatusBadge
            tone={
              focusSession.phase === "focus"
                ? "info"
                : focusSession.phase === "break"
                  ? "success"
                  : "neutral"
            }
            dot
            pulse={focusSession.phase !== "idle" && !focusSession.paused}
          >
            {focusSession.phase === "focus"
              ? focusSession.paused
                ? "Focus en pause"
                : "Focus en cours"
              : focusSession.phase === "break"
                ? "Pause chaude"
                : "Prêt"}
          </StatusBadge>
        </div>
      }
    >
      <div className="flex flex-col gap-4">
        <div className="flex flex-wrap items-center justify-between gap-4 rounded-xl border border-slate-800 bg-slate-950/65 px-4 py-3.5">
          <div className="flex items-center gap-3.5">
            <div
              className={`flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl border ${
                focusSession.phase === "break"
                  ? "border-emerald-400/40 bg-emerald-500/15 text-emerald-300"
                  : "border-sky-400/40 bg-sky-500/15 text-sky-300"
              }`}
            >
              {focusSession.phase === "break" ? (
                <Coffee className="h-6 w-6" />
              ) : (
                <Timer className="h-6 w-6" />
              )}
            </div>

            <div>
              <div className="font-mono text-3xl font-bold tracking-tight text-slate-50">
                {formatCountdown(focusSession.remainingSeconds)}
              </div>
              <p className="text-[11px] text-slate-400">
                {focusSession.phase === "focus"
                  ? "Éclairage neutre 4800 K · Concentration"
                  : focusSession.phase === "break"
                    ? "Ambiance chaude 2600 K · Pause"
                    : `${focusSession.focusMinutes} min Focus / ${focusSession.breakMinutes} min Pause`}
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {focusSession.phase === "idle" ? (
              <Button
                variant="primary"
                size="sm"
                onClick={startFocusSession}
                leftIcon={<Play className="h-3.5 w-3.5" />}
              >
                Démarrer Focus
              </Button>
            ) : (
              <>
                {focusSession.paused ? (
                  <Button
                    variant="primary"
                    size="sm"
                    onClick={resumeFocusSession}
                    leftIcon={<Play className="h-3.5 w-3.5" />}
                  >
                    Reprendre
                  </Button>
                ) : (
                  <Button
                    variant="secondary"
                    size="sm"
                    onClick={pauseFocusSession}
                    leftIcon={<Pause className="h-3.5 w-3.5" />}
                  >
                    Pause
                  </Button>
                )}
                <Button
                  variant="secondary"
                  size="sm"
                  onClick={skipFocusPhase}
                  leftIcon={<SkipForward className="h-3.5 w-3.5" />}
                >
                  Phase suivante
                </Button>
                <Button
                  variant="danger"
                  size="sm"
                  onClick={stopFocusSession}
                  leftIcon={<Square className="h-3.5 w-3.5" />}
                >
                  Arrêter
                </Button>
              </>
            )}
          </div>
        </div>

        {focusSession.phase !== "idle" && (
          <div className="h-1.5 w-full overflow-hidden rounded-full bg-slate-800">
            <div
              className={`h-full rounded-full transition-all duration-500 ${
                focusSession.phase === "break"
                  ? "bg-emerald-400"
                  : "bg-sky-400"
              }`}
              style={{ width: `${progressPct}%` }}
            />
          </div>
        )}

        <div className="grid grid-cols-1 gap-3 lg:grid-cols-2">
          {/* Choix du rythme */}
          <div className="flex flex-col gap-1.5">
            <span className="text-xs font-medium text-slate-400">
              Rythme de session
            </span>
            <div className="flex flex-wrap gap-1.5">
              {FOCUS_PRESETS.map((preset) => {
                const active = focusSession.presetId === preset.id;
                return (
                  <button
                    key={preset.id}
                    type="button"
                    onClick={() => selectFocusPreset(preset.id)}
                    className={`rounded-xl px-3 py-1.5 text-xs font-medium transition-colors cursor-pointer ${
                      active
                        ? "bg-sky-500 font-semibold text-slate-950"
                        : "bg-slate-800 text-slate-300 hover:bg-slate-700"
                    }`}
                  >
                    {preset.label}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Voyant Occupé */}
          <label className="flex flex-col gap-1.5 text-xs">
            <span className="font-medium text-slate-400">
              Voyant lumineux « Occupé / Pause » (optionnel)
            </span>
            <select
              value={focusSession.indicatorLightId ?? ""}
              onChange={(e) =>
                updateFocusLights(
                  focusSession.targetLightIds,
                  e.target.value || null,
                )
              }
              className="h-8 rounded-xl border border-slate-700/80 bg-slate-950/80 px-2.5 text-xs text-slate-100 outline-none focus:border-sky-500"
            >
              <option value="">Aucun voyant dédié</option>
              {lightEntities.map((light) => (
                <option key={light.entity_id} value={light.entity_id}>
                  {getEntityName(light)}
                </option>
              ))}
            </select>
          </label>
        </div>

        {/* Lampes d'ambiance couplées */}
        {lightEntities.length > 0 && (
          <div className="flex flex-col gap-1.5">
            <span className="text-xs font-medium text-slate-400">
              Lampes d&apos;ambiance bureau ({focusSession.targetLightIds.length})
            </span>
            <div className="flex flex-wrap gap-1.5">
              {lightEntities.map((light) => {
                const selected = focusSession.targetLightIds.includes(
                  light.entity_id,
                );
                return (
                  <button
                    key={light.entity_id}
                    type="button"
                    onClick={() => toggleTargetLight(light.entity_id)}
                    className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1 text-xs transition-colors cursor-pointer ${
                      selected
                        ? "border-sky-400/50 bg-sky-500/15 font-medium text-sky-200"
                        : "border-slate-800 bg-slate-900/60 text-slate-400 hover:border-slate-700 hover:text-slate-200"
                    }`}
                  >
                    {selected ? (
                      <Check className="h-3 w-3 text-sky-400" />
                    ) : (
                      <Lightbulb className="h-3 w-3 text-slate-500" />
                    )}
                    <span>{getEntityName(light)}</span>
                  </button>
                );
              })}
            </div>
          </div>
        )}
      </div>
    </Card>
  );
}
