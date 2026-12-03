import { useMemo, useState } from "react";
import {
  AlertTriangle,
  ChevronDown,
  ChevronUp,
  Euro,
  Gauge,
  ShieldCheck,
  Zap,
} from "lucide-react";
import { useAppStore } from "../../stores/appStore";
import { useEntitiesMap } from "../../stores/entityStore";
import {
  computeEnergyOverview,
  resolveEnergyConfig,
} from "../../utils/energyEngine";
import { getEntityName, isEntityToggleable } from "../../utils/haEntities";
import { Card } from "../ui/Card";
import { StatusBadge } from "../ui/StatusBadge";
import { Switch } from "../ui/Switch";

export function EnergyCockpitCard() {
  const {
    portableConfig,
    forgottenAlerts,
    updateEnergyConfig,
    toggleVitalEntity,
  } = useAppStore();
  const entities = useEntitiesMap();
  const [configOpen, setConfigOpen] = useState(false);

  const config = useMemo(
    () => resolveEnergyConfig(portableConfig.energy),
    [portableConfig.energy],
  );

  const overview = useMemo(
    () => computeEnergyOverview(entities, config),
    [entities, config],
  );

  const toggleableEntities = useMemo(
    () =>
      Object.values(entities)
        .filter((e) => isEntityToggleable(e))
        .sort((a, b) => getEntityName(a).localeCompare(getEntityName(b), "fr")),
    [entities],
  );

  const vitalSet = useMemo(
    () => new Set(config.vitalEntityIds),
    [config.vitalEntityIds],
  );

  const hasMeters =
    overview.powerReadings.length > 0 || overview.energyReadings.length > 0;

  if (!hasMeters && config.vitalEntityIds.length === 0 && !configOpen) {
    return (
      <Card className="p-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl border border-amber-500/25 bg-amber-500/10 text-amber-300">
              <Zap className="h-4 w-4" />
            </div>
            <div>
              <p className="text-xs font-semibold text-slate-100">
                Cockpit Énergie &amp; Prises vitales
              </p>
              <p className="text-[11px] text-slate-400">
                Aucun capteur de puissance (`W`) ou d&apos;énergie (`kWh`)
                détecté pour l&apos;instant. Vous pouvez tout de même verrouiller
                des prises vitales ou configurer vos tarifs.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => setConfigOpen(true)}
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-700/80 bg-slate-900/80 px-3 py-1.5 text-xs font-medium text-slate-200 hover:border-sky-500/60 cursor-pointer"
          >
            <span>Configurer</span>
            <ChevronDown className="h-3.5 w-3.5" />
          </button>
        </div>
      </Card>
    );
  }

  const maxSensorWatts = Math.max(
    1,
    ...overview.powerReadings.map((r) => r.watts),
  );

  return (
    <Card
      title="Cockpit Énergie, Coûts & Coupe-veille"
      subtitle="Suivi en temps réel des prises à mesure d'énergie (W / kWh / €), détection d'appareil oublié et protection anti-coupure des prises vitales."
      action={
        <div className="flex items-center gap-2">
          <StatusBadge
            tone={overview.rateInfo.isOffPeak ? "success" : "info"}
          >
            {overview.rateInfo.periodLabel} ·{" "}
            {overview.rateInfo.rateEurPerKwh.toFixed(3)} €/kWh
          </StatusBadge>
          <button
            type="button"
            onClick={() => setConfigOpen((v) => !v)}
            className="inline-flex items-center gap-1 rounded-xl border border-slate-700/80 bg-slate-900/80 px-2.5 py-1.5 text-xs font-medium text-slate-300 hover:border-slate-600 cursor-pointer"
          >
            <span>Réglages</span>
            {configOpen ? (
              <ChevronUp className="h-3.5 w-3.5" />
            ) : (
              <ChevronDown className="h-3.5 w-3.5" />
            )}
          </button>
        </div>
      }
    >
      <div className="flex flex-col gap-4">
        {forgottenAlerts.length > 0 && (
          <div className="flex items-start gap-2.5 rounded-xl border border-amber-500/40 bg-amber-500/12 px-3.5 py-2.5 text-xs text-amber-100">
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-300" />
            <div>
              <p className="font-semibold">
                Appareil(s) énergivore(s) détecté(s) pendant le verrouillage
              </p>
              <p className="mt-0.5 text-amber-200/90">
                {forgottenAlerts
                  .map(
                    (a) =>
                      `${a.sensorName} : ${a.watts} W (session verrouillée ${a.lockedMinutes} min)`,
                  )
                  .join(" · ")}
              </p>
            </div>
          </div>
        )}

        {/* KPIs temps réel */}
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          <div className="rounded-xl border border-slate-800 bg-slate-950/60 p-3">
            <p className="flex items-center gap-1.5 text-[11px] text-slate-400">
              <Gauge className="h-3.5 w-3.5 text-amber-400" />
              <span>Puissance instantanée</span>
            </p>
            <p className="mt-1 font-mono text-xl font-bold text-slate-50">
              {overview.totalWatts.toFixed(1)} W
            </p>
          </div>

          <div className="rounded-xl border border-slate-800 bg-slate-950/60 p-3">
            <p className="flex items-center gap-1.5 text-[11px] text-slate-400">
              <Euro className="h-3.5 w-3.5 text-sky-400" />
              <span>Coût horaire / mois</span>
            </p>
            <p className="mt-1 font-mono text-xl font-bold text-slate-50">
              {overview.costPerHourEur.toFixed(3)} €/h
            </p>
            <p className="text-[10px] text-slate-500">
              ≈ {overview.projectedMonthlyEur.toFixed(2)} € / mois à ce rythme
            </p>
          </div>

          <div className="rounded-xl border border-slate-800 bg-slate-950/60 p-3">
            <p className="flex items-center gap-1.5 text-[11px] text-slate-400">
              <Zap className="h-3.5 w-3.5 text-violet-400" />
              <span>Cumul mesuré</span>
            </p>
            <p className="mt-1 font-mono text-xl font-bold text-slate-50">
              {overview.totalKwh.toFixed(2)} kWh
            </p>
            <p className="text-[10px] text-slate-500">
              ≈ {overview.cumulativeCostEur.toFixed(2)} €
            </p>
          </div>

          <div className="rounded-xl border border-slate-800 bg-slate-950/60 p-3">
            <p className="flex items-center gap-1.5 text-[11px] text-slate-400">
              <ShieldCheck className="h-3.5 w-3.5 text-emerald-400" />
              <span>Prises vitales</span>
            </p>
            <p className="mt-1 font-mono text-xl font-bold text-slate-50">
              {config.vitalEntityIds.length}
            </p>
            <p className="text-[10px] text-slate-500">
              Verrouillées anti-coupure
            </p>
          </div>
        </div>

        {/* Répartition par capteur de puissance */}
        {overview.powerReadings.length > 0 && (
          <div className="flex flex-col gap-2">
            {overview.powerReadings.map((reading) => {
              const widthPct = Math.max(
                4,
                Math.min(100, Math.round((reading.watts / maxSensorWatts) * 100)),
              );
              return (
                <div
                  key={reading.entityId}
                  className="flex flex-col gap-1 rounded-xl border border-slate-800/80 bg-slate-950/45 px-3 py-2"
                >
                  <div className="flex items-center justify-between text-xs">
                    <span className="truncate font-medium text-slate-200">
                      {reading.name}
                    </span>
                    <span className="font-mono font-semibold text-amber-300">
                      {reading.watts.toFixed(1)} W
                    </span>
                  </div>
                  <div className="h-1.5 w-full overflow-hidden rounded-full bg-slate-800">
                    <div
                      className="h-full rounded-full bg-gradient-to-r from-sky-400 to-amber-400 transition-all duration-300"
                      style={{ width: `${widthPct}%` }}
                    />
                  </div>
                </div>
              );
            })}
          </div>
        )}

        {/* Panneau de réglages (tarifs, coupe-veille, prises vitales) */}
        {configOpen && (
          <div className="flex flex-col gap-4 rounded-xl border border-slate-800 bg-slate-950/65 p-4">
            <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
              {/* Grille tarifaire */}
              <div className="flex flex-col gap-2.5">
                <p className="text-xs font-semibold text-slate-200">
                  Grille tarifaire électrique
                </p>
                <div className="flex gap-2">
                  <button
                    type="button"
                    onClick={() => void updateEnergyConfig({ tariffMode: "base" })}
                    className={`rounded-lg px-3 py-1.5 text-xs font-medium cursor-pointer ${
                      config.tariffMode === "base"
                        ? "bg-sky-500 text-slate-950 font-semibold"
                        : "bg-slate-800 text-slate-300 hover:bg-slate-700"
                    }`}
                  >
                    Option Base
                  </button>
                  <button
                    type="button"
                    onClick={() => void updateEnergyConfig({ tariffMode: "hp_hc" })}
                    className={`rounded-lg px-3 py-1.5 text-xs font-medium cursor-pointer ${
                      config.tariffMode === "hp_hc"
                        ? "bg-sky-500 text-slate-950 font-semibold"
                        : "bg-slate-800 text-slate-300 hover:bg-slate-700"
                    }`}
                  >
                    Heures Pleines / Creuses
                  </button>
                </div>

                {config.tariffMode === "base" ? (
                  <label className="flex flex-col gap-1 text-xs text-slate-300">
                    <span className="text-[11px] text-slate-400">
                      Tarif Base (€/kWh)
                    </span>
                    <input
                      type="number"
                      min={0}
                      max={5}
                      step={0.001}
                      value={(config.baseRateMilliEur / 1000).toFixed(3)}
                      onChange={(e) =>
                        void updateEnergyConfig({
                          baseRateMilliEur: Math.round(
                            Number(e.target.value) * 1000,
                          ),
                        })
                      }
                      className="h-8 w-36 rounded-lg border border-slate-700 bg-slate-950 px-2 font-mono text-xs text-slate-100 outline-none focus:border-sky-500"
                    />
                  </label>
                ) : (
                  <div className="grid grid-cols-2 gap-2 text-xs">
                    <label className="flex flex-col gap-1">
                      <span className="text-[10px] text-slate-400">
                        Heures Pleines (€/kWh)
                      </span>
                      <input
                        type="number"
                        min={0}
                        max={5}
                        step={0.001}
                        value={(config.peakRateMilliEur / 1000).toFixed(3)}
                        onChange={(e) =>
                          void updateEnergyConfig({
                            peakRateMilliEur: Math.round(
                              Number(e.target.value) * 1000,
                            ),
                          })
                        }
                        className="h-8 rounded-lg border border-slate-700 bg-slate-950 px-2 font-mono text-xs text-slate-100 outline-none focus:border-sky-500"
                      />
                    </label>
                    <label className="flex flex-col gap-1">
                      <span className="text-[10px] text-emerald-300">
                        Heures Creuses (€/kWh)
                      </span>
                      <input
                        type="number"
                        min={0}
                        max={5}
                        step={0.001}
                        value={(config.offPeakRateMilliEur / 1000).toFixed(3)}
                        onChange={(e) =>
                          void updateEnergyConfig({
                            offPeakRateMilliEur: Math.round(
                              Number(e.target.value) * 1000,
                            ),
                          })
                        }
                        className="h-8 rounded-lg border border-slate-700 bg-slate-950 px-2 font-mono text-xs text-slate-100 outline-none focus:border-sky-500"
                      />
                    </label>
                    <label className="flex flex-col gap-1">
                      <span className="text-[10px] text-slate-400">
                        Début HC
                      </span>
                      <input
                        type="time"
                        value={config.offPeakStart}
                        onChange={(e) =>
                          void updateEnergyConfig({ offPeakStart: e.target.value })
                        }
                        className="h-8 rounded-lg border border-slate-700 bg-slate-950 px-2 font-mono text-xs text-slate-100 outline-none focus:border-sky-500"
                      />
                    </label>
                    <label className="flex flex-col gap-1">
                      <span className="text-[10px] text-slate-400">Fin HC</span>
                      <input
                        type="time"
                        value={config.offPeakEnd}
                        onChange={(e) =>
                          void updateEnergyConfig({ offPeakEnd: e.target.value })
                        }
                        className="h-8 rounded-lg border border-slate-700 bg-slate-950 px-2 font-mono text-xs text-slate-100 outline-none focus:border-sky-500"
                      />
                    </label>
                  </div>
                )}
              </div>

              {/* Détection appareil oublié & coupe-veille */}
              <div className="flex flex-col gap-2.5">
                <div className="flex items-center justify-between">
                  <p className="text-xs font-semibold text-slate-200">
                    Détection d&apos;appareil oublié (session verrouillée)
                  </p>
                  <Switch
                    checked={config.forgottenDeviceAlertEnabled}
                    onChange={(checked) =>
                      void updateEnergyConfig({
                        forgottenDeviceAlertEnabled: checked,
                      })
                    }
                    aria-label="Activer l'alerte d'appareil oublié"
                  />
                </div>
                <div className="grid grid-cols-2 gap-2 text-xs">
                  <label className="flex flex-col gap-1">
                    <span className="text-[10px] text-slate-400">
                      Seuil de puissance (W)
                    </span>
                    <input
                      type="number"
                      min={5}
                      max={5000}
                      step={5}
                      value={config.forgottenPowerThresholdWatts}
                      onChange={(e) =>
                        void updateEnergyConfig({
                          forgottenPowerThresholdWatts: Number(e.target.value),
                        })
                      }
                      className="h-8 rounded-lg border border-slate-700 bg-slate-950 px-2 font-mono text-xs text-slate-100 outline-none focus:border-sky-500"
                    />
                  </label>
                  <label className="flex flex-col gap-1">
                    <span className="text-[10px] text-slate-400">
                      Verrouillé depuis (min)
                    </span>
                    <input
                      type="number"
                      min={1}
                      max={480}
                      step={5}
                      value={config.forgottenLockedMinutes}
                      onChange={(e) =>
                        void updateEnergyConfig({
                          forgottenLockedMinutes: Number(e.target.value),
                        })
                      }
                      className="h-8 rounded-lg border border-slate-700 bg-slate-950 px-2 font-mono text-xs text-slate-100 outline-none focus:border-sky-500"
                    />
                  </label>
                </div>
                <div className="flex items-center justify-between rounded-lg border border-slate-800 bg-slate-900/60 px-3 py-2 text-xs">
                  <span className="text-slate-300">
                    Couper automatiquement les prises non vitales
                  </span>
                  <Switch
                    checked={config.forgottenAutoCutoff}
                    onChange={(checked) =>
                      void updateEnergyConfig({ forgottenAutoCutoff: checked })
                    }
                    aria-label="Activer la coupure automatique des prises non vitales"
                  />
                </div>
              </div>
            </div>

            {/* Prises vitales protégées */}
            <div className="flex flex-col gap-2 border-t border-slate-800/80 pt-3">
              <p className="flex items-center gap-1.5 text-xs font-semibold text-emerald-200">
                <ShieldCheck className="h-3.5 w-3.5 text-emerald-400" />
                <span>
                  Protection « Prises vitales » (verrouillage anti-coupure
                  accidentelle)
                </span>
              </p>
              <div className="flex flex-wrap gap-1.5">
                {toggleableEntities.length === 0 ? (
                  <span className="text-[11px] text-slate-500">
                    Aucun appareil pilotable disponible.
                  </span>
                ) : (
                  toggleableEntities.map((ent) => {
                    const vital = vitalSet.has(ent.entity_id);
                    return (
                      <button
                        key={ent.entity_id}
                        type="button"
                        onClick={() => void toggleVitalEntity(ent.entity_id)}
                        className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1 text-xs transition-colors cursor-pointer ${
                          vital
                            ? "border-emerald-400/50 bg-emerald-500/15 font-medium text-emerald-200"
                            : "border-slate-800 bg-slate-900/60 text-slate-400 hover:border-slate-700 hover:text-slate-200"
                        }`}
                      >
                        <ShieldCheck
                          className={`h-3 w-3 ${
                            vital ? "text-emerald-400" : "text-slate-600"
                          }`}
                        />
                        <span>{getEntityName(ent)}</span>
                      </button>
                    );
                  })
                )}
              </div>
            </div>
          </div>
        )}
      </div>
    </Card>
  );
}
