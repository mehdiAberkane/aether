import { useEffect, useMemo, useState } from "react";
import {
  Check,
  Lightbulb,
  PauseCircle,
  Play,
  RotateCcw,
  Sun,
} from "lucide-react";
import { useAppStore } from "../../stores/appStore";
import { useEntitiesMap, useEntity } from "../../stores/entityStore";
import {
  computeCircadianTarget,
  kelvinToPreviewHex,
  resolveCircadianConfig,
} from "../../utils/circadianEngine";
import { getEntityDomain, getEntityName } from "../../utils/haEntities";
import { Button } from "../ui/Button";
import { Card } from "../ui/Card";
import { StatusBadge } from "../ui/StatusBadge";
import { Switch } from "../ui/Switch";

const OVERRIDE_PRESETS = [15, 30, 60, 120];

export function CircadianCard() {
  const {
    portableConfig,
    haStatus,
    circadianPauses,
    updateCircadianConfig,
    applyCircadianNow,
    resumeCircadianEntity,
  } = useAppStore();
  const entities = useEntitiesMap();
  const sunEntity = useEntity("sun.sun");

  const config = useMemo(
    () => resolveCircadianConfig(portableConfig.circadian),
    [portableConfig.circadian],
  );

  const [nowMs, setNowMs] = useState(() => Date.now());
  useEffect(() => {
    const timer = window.setInterval(() => setNowMs(Date.now()), 30_000);
    return () => window.clearInterval(timer);
  }, []);

  const target = useMemo(
    () => computeCircadianTarget(config, sunEntity, new Date(nowMs)),
    [config, sunEntity, nowMs],
  );

  const lightEntities = useMemo(
    () =>
      Object.values(entities)
        .filter((e) => getEntityDomain(e.entity_id) === "light")
        .sort((a, b) => getEntityName(a).localeCompare(getEntityName(b), "fr")),
    [entities],
  );

  const previewHex = kelvinToPreviewHex(target.colorTempKelvin);

  function toggleLamp(entityId: string) {
    const exists = config.entityIds.includes(entityId);
    const nextIds = exists
      ? config.entityIds.filter((id) => id !== entityId)
      : [...config.entityIds, entityId];
    void updateCircadianConfig({ entityIds: nextIds });
  }

  return (
    <Card
      title="Éclairage circadien adaptatif (« Rythme Solaire »)"
      subtitle="Ajuste automatiquement la température de couleur (Kelvin) et l'intensité de vos lampes selon la courbe solaire (sun.sun), avec pause intelligente en cas de modification manuelle."
      action={
        <div className="flex items-center gap-2.5">
          <StatusBadge tone={config.enabled ? "success" : "neutral"} dot>
            {config.enabled ? "Actif" : "Inactif"}
          </StatusBadge>
          <Switch
            checked={config.enabled}
            onChange={(checked) => void updateCircadianConfig({ enabled: checked })}
            aria-label="Activer l'éclairage circadien"
          />
        </div>
      }
    >
      <div className="flex flex-col gap-4">
        {/* Aperçu en direct de la courbe solaire */}
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-800 bg-slate-950/60 px-4 py-3">
          <div className="flex items-center gap-3">
            <span
              className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-white/15 shadow-inner"
              style={{ backgroundColor: `${previewHex}33`, color: previewHex }}
            >
              <Sun className="h-5 w-5" />
            </span>
            <div>
              <p className="text-xs font-semibold text-slate-100">
                {target.phaseLabel}
              </p>
              <p className="mt-0.5 text-[11px] text-slate-400">
                Cible actuelle :{" "}
                <strong className="font-mono text-slate-200">
                  {target.colorTempKelvin} K
                </strong>{" "}
                ·{" "}
                <strong className="font-mono text-slate-200">
                  {target.brightnessPercent} %
                </strong>{" "}
                ·{" "}
                {target.source === "sun_elevation"
                  ? `sun.sun (${target.elevationDeg}°)`
                  : "Horloge locale"}
              </p>
            </div>
          </div>

          <Button
            variant="secondary"
            size="sm"
            disabled={haStatus !== "connected" || config.entityIds.length === 0}
            onClick={() => void applyCircadianNow()}
            leftIcon={<Play className="h-3.5 w-3.5" />}
          >
            Appliquer maintenant
          </Button>
        </div>

        {/* Plages Kelvin / Luminosité / Pause intelligente */}
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
          <div className="rounded-xl border border-slate-800/80 bg-slate-900/50 p-3">
            <p className="text-[11px] font-medium text-slate-400">
              Plage de température (Kelvin)
            </p>
            <div className="mt-2 flex items-center gap-2 text-xs">
              <label className="flex flex-1 flex-col gap-1">
                <span className="text-[10px] text-amber-300">Soir (chaud)</span>
                <input
                  type="number"
                  min={1800}
                  max={4500}
                  step={100}
                  value={config.minKelvin}
                  onChange={(e) =>
                    void updateCircadianConfig({
                      minKelvin: Number(e.target.value),
                    })
                  }
                  className="h-8 rounded-lg border border-slate-700 bg-slate-950 px-2 font-mono text-xs text-slate-100 outline-none focus:border-sky-500"
                />
              </label>
              <label className="flex flex-1 flex-col gap-1">
                <span className="text-[10px] text-sky-300">Jour (froid)</span>
                <input
                  type="number"
                  min={3500}
                  max={6500}
                  step={100}
                  value={config.maxKelvin}
                  onChange={(e) =>
                    void updateCircadianConfig({
                      maxKelvin: Number(e.target.value),
                    })
                  }
                  className="h-8 rounded-lg border border-slate-700 bg-slate-950 px-2 font-mono text-xs text-slate-100 outline-none focus:border-sky-500"
                />
              </label>
            </div>
          </div>

          <div className="rounded-xl border border-slate-800/80 bg-slate-900/50 p-3">
            <p className="text-[11px] font-medium text-slate-400">
              Plage d&apos;intensité (%)
            </p>
            <div className="mt-2 flex items-center gap-2 text-xs">
              <label className="flex flex-1 flex-col gap-1">
                <span className="text-[10px] text-slate-400">Min (nuit)</span>
                <input
                  type="number"
                  min={5}
                  max={100}
                  step={5}
                  value={config.minBrightnessPercent}
                  onChange={(e) =>
                    void updateCircadianConfig({
                      minBrightnessPercent: Number(e.target.value),
                    })
                  }
                  className="h-8 rounded-lg border border-slate-700 bg-slate-950 px-2 font-mono text-xs text-slate-100 outline-none focus:border-sky-500"
                />
              </label>
              <label className="flex flex-1 flex-col gap-1">
                <span className="text-[10px] text-slate-400">Max (jour)</span>
                <input
                  type="number"
                  min={10}
                  max={100}
                  step={5}
                  value={config.maxBrightnessPercent}
                  onChange={(e) =>
                    void updateCircadianConfig({
                      maxBrightnessPercent: Number(e.target.value),
                    })
                  }
                  className="h-8 rounded-lg border border-slate-700 bg-slate-950 px-2 font-mono text-xs text-slate-100 outline-none focus:border-sky-500"
                />
              </label>
            </div>
          </div>

          <div className="rounded-xl border border-slate-800/80 bg-slate-900/50 p-3">
            <p className="text-[11px] font-medium text-slate-400">
              Pause intelligente après réglage manuel
            </p>
            <div className="mt-2 flex flex-wrap gap-1.5">
              {OVERRIDE_PRESETS.map((mins) => {
                const active = config.manualOverrideMinutes === mins;
                return (
                  <button
                    key={mins}
                    type="button"
                    onClick={() =>
                      void updateCircadianConfig({ manualOverrideMinutes: mins })
                    }
                    className={`rounded-lg px-2.5 py-1.5 text-xs font-medium transition-colors cursor-pointer ${
                      active
                        ? "bg-sky-500 text-slate-950 font-semibold"
                        : "bg-slate-800 text-slate-300 hover:bg-slate-700"
                    }`}
                  >
                    {mins} min
                  </button>
                );
              })}
            </div>
          </div>
        </div>

        {/* Sélection des lampes suivies */}
        <div className="flex flex-col gap-2">
          <div className="flex items-center justify-between text-xs">
            <span className="font-medium text-slate-300">
              Lampes pilotées ({config.entityIds.length})
            </span>
            {lightEntities.length === 0 && (
              <span className="text-[11px] text-slate-500">
                Connectez Home Assistant ou activez le Bac à sable pour choisir
                vos lampes.
              </span>
            )}
          </div>

          {lightEntities.length > 0 && (
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-3">
              {lightEntities.map((light) => {
                const selected = config.entityIds.includes(light.entity_id);
                const pausedUntil = circadianPauses[light.entity_id] ?? 0;
                const remainingMin =
                  pausedUntil > nowMs
                    ? Math.max(1, Math.ceil((pausedUntil - nowMs) / 60_000))
                    : 0;

                return (
                  <div
                    key={light.entity_id}
                    className={`flex items-center justify-between gap-2 rounded-xl border px-3 py-2 text-xs transition-colors ${
                      selected
                        ? "border-amber-400/40 bg-amber-500/10 text-slate-100"
                        : "border-slate-800 bg-slate-950/50 text-slate-400 hover:border-slate-700"
                    }`}
                  >
                    <button
                      type="button"
                      onClick={() => toggleLamp(light.entity_id)}
                      className="flex min-w-0 flex-1 items-center gap-2 text-left cursor-pointer"
                    >
                      <span
                        className={`flex h-5 w-5 shrink-0 items-center justify-center rounded-md border ${
                          selected
                            ? "border-amber-400 bg-amber-400 text-slate-950"
                            : "border-slate-700 bg-slate-900"
                        }`}
                      >
                        {selected ? (
                          <Check className="h-3.5 w-3.5" />
                        ) : (
                          <Lightbulb className="h-3 w-3 text-slate-500" />
                        )}
                      </span>
                      <span className="truncate font-medium">
                        {getEntityName(light)}
                      </span>
                    </button>

                    {selected && remainingMin > 0 && (
                      <button
                        type="button"
                        onClick={() => resumeCircadianEntity(light.entity_id)}
                        title="En pause manuelle — cliquer pour reprendre le Rythme Solaire"
                        className="inline-flex shrink-0 items-center gap-1 rounded-lg border border-amber-400/40 bg-amber-500/15 px-2 py-0.5 text-[10px] font-medium text-amber-200 hover:bg-amber-500/25 cursor-pointer"
                      >
                        <PauseCircle className="h-3 w-3" />
                        <span>{remainingMin}m</span>
                        <RotateCcw className="h-2.5 w-2.5" />
                      </button>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>
    </Card>
  );
}
