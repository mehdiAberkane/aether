import { useMemo, useState } from "react";
import {
  Activity,
  AlertTriangle,
  BatteryLow,
  CheckCircle2,
  Download,
  Lock,
  Radio,
  RefreshCw,
  ScrollText,
  ShieldAlert,
  ShieldCheck,
  Trash2,
  WifiOff,
  Workflow,
} from "lucide-react";
import {
  probeMqttAnonymous,
  type MqttProbeResult,
} from "../services/watchtowerService";
import { useAppStore } from "../stores/appStore";
import { useEntitiesMap } from "../stores/entityStore";
import {
  ACTIVITY_LOG_SOURCE_LABELS,
  auditHomeAssistantUrl,
  computeWatchtowerScore,
  detectAutomationLoops,
  evaluateLatencyStats,
  filterActivityLogs,
  findLowBatteryEntities,
  findOfflineEntities,
  type ActivityLogSource,
  type ActivityLogStatus,
} from "../utils/watchtower";

function formatShortTime(iso: string): string {
  try {
    return new Date(iso).toLocaleString("fr-FR", {
      day: "2-digit",
      month: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
      second: "2-digit",
    });
  } catch {
    return iso;
  }
}

export function WatchtowerPage() {
  const {
    portableConfig,
    haCredentialsStatus,
    haStatus,
    mockMode,
    wsLatencySamples,
    pingHaNow,
    activityLogs,
    clearActivityLogs,
    recordActivity,
  } = useAppStore();
  const entities = useEntitiesMap();

  const [mqttHost, setMqttHost] = useState("127.0.0.1");
  const [mqttPort, setMqttPort] = useState("1883");
  const [mqttProbing, setMqttProbing] = useState(false);
  const [mqttResult, setMqttResult] = useState<MqttProbeResult | null>(null);
  const [mqttError, setMqttError] = useState<string | null>(null);
  const [pinging, setPinging] = useState(false);

  const [logSourceFilter, setLogSourceFilter] = useState<
    ActivityLogSource | "all"
  >("all");
  const [logStatusFilter, setLogStatusFilter] = useState<
    ActivityLogStatus | "all"
  >("all");
  const [logQuery, setLogQuery] = useState("");

  const offlineEntities = useMemo(
    () => findOfflineEntities(entities),
    [entities],
  );
  const lowBatteries = useMemo(
    () => findLowBatteryEntities(entities),
    [entities],
  );
  const urlAudit = useMemo(
    () =>
      auditHomeAssistantUrl(
        haCredentialsStatus.url || portableConfig.homeAssistantUrl,
      ),
    [haCredentialsStatus.url, portableConfig.homeAssistantUrl],
  );
  const automationLoops = useMemo(
    () =>
      detectAutomationLoops(
        portableConfig.automations,
        portableConfig.groups,
        portableConfig.scenes,
      ),
    [portableConfig.automations, portableConfig.groups, portableConfig.scenes],
  );
  const latencyStats = useMemo(
    () => evaluateLatencyStats(wsLatencySamples),
    [wsLatencySamples],
  );

  const scoreSummary = useMemo(
    () =>
      computeWatchtowerScore({
        offlineCount: offlineEntities.length,
        criticalBatteryCount: lowBatteries.filter(
          (b) => b.severity === "critical",
        ).length,
        warningBatteryCount: lowBatteries.filter(
          (b) => b.severity === "warning",
        ).length,
        urlSeverity: urlAudit.severity,
        mqttAnonymousAllowed: mqttResult?.status === "anonymous_allowed",
        automationLoopCount: automationLoops.length,
      }),
    [
      offlineEntities.length,
      lowBatteries,
      urlAudit.severity,
      mqttResult?.status,
      automationLoops.length,
    ],
  );

  const filteredLogs = useMemo(
    () =>
      filterActivityLogs(activityLogs, {
        source: logSourceFilter,
        status: logStatusFilter,
        query: logQuery,
      }),
    [activityLogs, logSourceFilter, logStatusFilter, logQuery],
  );

  const handleManualPing = async () => {
    setPinging(true);
    try {
      await pingHaNow();
    } finally {
      setPinging(false);
    }
  };

  const handleProbeMqtt = async () => {
    setMqttProbing(true);
    setMqttError(null);
    const parsedPort = Number.parseInt(mqttPort, 10);
    if (!Number.isFinite(parsedPort) || parsedPort < 1 || parsedPort > 65535) {
      setMqttError("Port MQTT invalide (1 à 65535).");
      setMqttProbing(false);
      return;
    }
    try {
      const res = await probeMqttAnonymous(mqttHost, parsedPort, mockMode);
      setMqttResult(res);
      recordActivity({
        source: "system",
        action: "Sonde sécurité MQTT",
        target: `${res.host}:${res.port}`,
        details: res.status,
        status: res.status === "anonymous_allowed" ? "error" : "success",
      });
    } catch (err: unknown) {
      setMqttError(String(err));
      setMqttResult(null);
    } finally {
      setMqttProbing(false);
    }
  };

  const handleExportLogs = () => {
    const blob = new Blob([JSON.stringify(activityLogs, null, 2)], {
      type: "application/json",
    });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement("a");
    anchor.href = url;
    anchor.download = `aether-audit-log-${new Date().toISOString().slice(0, 10)}.json`;
    anchor.click();
    URL.revokeObjectURL(url);
  };

  const scoreTone =
    scoreSummary.grade === "healthy"
      ? "text-emerald-300 border-emerald-500/30 bg-emerald-500/10"
      : scoreSummary.grade === "attention"
        ? "text-amber-300 border-amber-500/30 bg-amber-500/10"
        : "text-rose-300 border-rose-500/30 bg-rose-500/10";

  return (
    <div className="space-y-6">
      {/* Bandeau KPI principal */}
      <section className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-4">
        <div
          className={`rounded-2xl border p-4 backdrop-blur-md ${scoreTone}`}
        >
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold tracking-wide uppercase opacity-80">
              Score Watchtower
            </span>
            {scoreSummary.grade === "healthy" ? (
              <ShieldCheck className="h-5 w-5" />
            ) : (
              <ShieldAlert className="h-5 w-5" />
            )}
          </div>
          <div className="mt-2 flex items-baseline gap-2">
            <span className="font-mono text-3xl font-bold">
              {scoreSummary.score}
            </span>
            <span className="text-xs opacity-75">/ 100</span>
          </div>
          <p className="mt-1 text-xs opacity-80">
            {scoreSummary.criticalCount} critique(s) ·{" "}
            {scoreSummary.warningCount} avertissement(s)
          </p>
        </div>

        <div className="rounded-2xl border border-slate-800/90 bg-slate-900/70 p-4">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold tracking-wide text-slate-400 uppercase">
              Latence WebSocket HA
            </span>
            <button
              type="button"
              onClick={() => void handleManualPing()}
              disabled={haStatus !== "connected" || pinging}
              className="inline-flex items-center gap-1 rounded-lg border border-slate-700/80 bg-slate-800/80 px-2 py-0.5 text-[11px] font-medium text-slate-300 transition-colors hover:border-sky-500/50 hover:text-sky-200 disabled:opacity-40 cursor-pointer"
            >
              <RefreshCw
                className={`h-3 w-3 ${pinging ? "animate-spin" : ""}`}
              />
              Ping
            </button>
          </div>
          <div className="mt-2 flex items-baseline gap-2">
            <span className="font-mono text-2xl font-bold text-slate-50">
              {latencyStats.currentMs !== null
                ? `${latencyStats.currentMs} ms`
                : "—"}
            </span>
            {latencyStats.averageMs !== null && (
              <span className="text-xs text-slate-400">
                moy. {latencyStats.averageMs} ms
              </span>
            )}
          </div>
          {wsLatencySamples.length > 0 && (
            <div
              className="mt-2 flex h-6 items-end gap-1"
              aria-label="Historique de latence WebSocket"
            >
              {wsLatencySamples.map((ms, idx) => {
                const maxVal = Math.max(...wsLatencySamples, 40);
                const heightPct = Math.max(18, Math.round((ms / maxVal) * 100));
                const barColor =
                  ms < 40
                    ? "bg-emerald-400/80"
                    : ms < 120
                      ? "bg-amber-400/80"
                      : "bg-rose-400/80";
                return (
                  <div
                    key={`${idx}-${ms}`}
                    title={`${ms} ms`}
                    className={`flex-1 rounded-sm ${barColor}`}
                    style={{ height: `${heightPct}%` }}
                  />
                );
              })}
            </div>
          )}
        </div>

        <div className="rounded-2xl border border-slate-800/90 bg-slate-900/70 p-4">
          <div className="flex items-center justify-between text-slate-400">
            <span className="text-xs font-semibold tracking-wide uppercase">
              Appareils hors-ligne
            </span>
            <WifiOff className="h-4 w-4 text-slate-400" />
          </div>
          <div className="mt-2 font-mono text-2xl font-bold text-slate-50">
            {offlineEntities.length}
          </div>
          <p className="mt-1 text-xs text-slate-400">
            {offlineEntities.length === 0
              ? "Tous les appareils répondent."
              : "Entités en état unavailable ou unknown."}
          </p>
        </div>

        <div className="rounded-2xl border border-slate-800/90 bg-slate-900/70 p-4">
          <div className="flex items-center justify-between text-slate-400">
            <span className="text-xs font-semibold tracking-wide uppercase">
              Batteries faibles
            </span>
            <BatteryLow className="h-4 w-4 text-slate-400" />
          </div>
          <div className="mt-2 font-mono text-2xl font-bold text-slate-50">
            {lowBatteries.length}
          </div>
          <p className="mt-1 text-xs text-slate-400">
            {lowBatteries.length === 0
              ? "Aucun capteur sous 25 %."
              : "Capteurs à recharger ou piles à remplacer."}
          </p>
        </div>
      </section>

      {/* Diagnostic de sécurité local */}
      <section className="rounded-2xl border border-slate-800/90 bg-slate-900/70 p-5">
        <div className="mb-4 flex items-center gap-2">
          <Lock className="h-4 w-4 text-sky-400" />
          <h2 className="text-sm font-semibold text-slate-100">
            Diagnostic de sécurité local
          </h2>
        </div>

        <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
          {/* 1. Audit URL Home Assistant */}
          <div className="rounded-xl border border-slate-800 bg-slate-950/60 p-4">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-semibold text-slate-300">
                Transport Home Assistant
              </span>
              {urlAudit.severity === "ok" ? (
                <CheckCircle2 className="h-4 w-4 text-emerald-400" />
              ) : (
                <AlertTriangle
                  className={`h-4 w-4 ${
                    urlAudit.severity === "critical"
                      ? "text-rose-400"
                      : "text-amber-400"
                  }`}
                />
              )}
            </div>
            <p className="mt-2 text-sm font-medium text-slate-100">
              {urlAudit.title}
            </p>
            <p className="mt-1 text-xs text-slate-400">{urlAudit.details}</p>
            {urlAudit.recommendation && (
              <p className="mt-2 rounded-lg border border-amber-500/20 bg-amber-500/10 p-2 text-[11px] text-amber-200">
                {urlAudit.recommendation}
              </p>
            )}
          </div>

          {/* 2. Sonde d'exposition anonyme MQTT */}
          <div className="rounded-xl border border-slate-800 bg-slate-950/60 p-4">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-semibold text-slate-300">
                Exposition anonyme MQTT
              </span>
              <Radio className="h-4 w-4 text-sky-400" />
            </div>
            <p className="mt-1 text-xs text-slate-400">
              Vérifie qu&apos;un broker Mosquitto local refuse les connexions sans
              identifiants (réseau local uniquement).
            </p>
            <div className="mt-3 flex gap-2">
              <input
                type="text"
                value={mqttHost}
                onChange={(e) => setMqttHost(e.target.value)}
                placeholder="127.0.0.1"
                aria-label="Hôte MQTT"
                className="h-8 min-w-0 flex-1 rounded-lg border border-slate-700 bg-slate-900 px-2.5 font-mono text-xs text-slate-100 outline-none focus:border-sky-500"
              />
              <input
                type="text"
                value={mqttPort}
                onChange={(e) => setMqttPort(e.target.value)}
                placeholder="1883"
                aria-label="Port MQTT"
                className="h-8 w-16 rounded-lg border border-slate-700 bg-slate-900 px-2 font-mono text-xs text-slate-100 outline-none focus:border-sky-500"
              />
              <button
                type="button"
                onClick={() => void handleProbeMqtt()}
                disabled={mqttProbing}
                className="h-8 shrink-0 rounded-lg bg-sky-500/20 px-3 text-xs font-medium text-sky-200 ring-1 ring-inset ring-sky-400/30 transition-colors hover:bg-sky-500/30 disabled:opacity-50 cursor-pointer"
              >
                {mqttProbing ? "Test..." : "Tester"}
              </button>
            </div>
            {mqttError && (
              <p className="mt-2 rounded-lg border border-rose-500/30 bg-rose-500/10 p-2 text-[11px] text-rose-200">
                {mqttError}
              </p>
            )}
            {mqttResult && (
              <p
                className={`mt-2 rounded-lg border p-2 text-[11px] ${
                  mqttResult.status === "anonymous_allowed"
                    ? "border-rose-500/30 bg-rose-500/10 text-rose-200"
                    : mqttResult.status === "auth_required"
                      ? "border-emerald-500/30 bg-emerald-500/10 text-emerald-200"
                      : "border-slate-700 bg-slate-900 text-slate-300"
                }`}
              >
                {mqttResult.message}
              </p>
            )}
          </div>

          {/* 3. Détection de boucles d'automatisation */}
          <div className="rounded-xl border border-slate-800 bg-slate-950/60 p-4">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-semibold text-slate-300">
                Boucles d&apos;automatisations
              </span>
              <Workflow className="h-4 w-4 text-sky-400" />
            </div>
            {automationLoops.length === 0 ? (
              <div className="mt-2 flex items-start gap-2 text-xs text-emerald-300">
                <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" />
                <span>
                  Aucune boucle directe ou cyclique détectée parmi vos{" "}
                  {portableConfig.automations.length} règle(s).
                </span>
              </div>
            ) : (
              <ul className="mt-2 space-y-2">
                {automationLoops.map((loop) => (
                  <li
                    key={loop.id}
                    className="rounded-lg border border-amber-500/30 bg-amber-500/10 p-2 text-[11px] text-amber-200"
                  >
                    {loop.summary}
                  </li>
                ))}
              </ul>
            )}
          </div>
        </div>
      </section>

      {/* Santé du parc IoT (hors-ligne & batteries) */}
      <section className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <div className="rounded-2xl border border-slate-800/90 bg-slate-900/70 p-5">
          <div className="mb-3 flex items-center justify-between">
            <div className="flex items-center gap-2">
              <WifiOff className="h-4 w-4 text-amber-400" />
              <h2 className="text-sm font-semibold text-slate-100">
                Appareils hors-ligne ({offlineEntities.length})
              </h2>
            </div>
          </div>
          {offlineEntities.length === 0 ? (
            <p className="text-xs text-slate-400">
              Aucun appareil en état <code>unavailable</code> ou{" "}
              <code>unknown</code>.
            </p>
          ) : (
            <ul className="max-h-56 space-y-2 overflow-y-auto pr-1">
              {offlineEntities.map((item) => (
                <li
                  key={item.entityId}
                  className="flex items-center justify-between rounded-xl border border-slate-800 bg-slate-950/60 px-3 py-2 text-xs"
                >
                  <div className="min-w-0">
                    <div className="truncate font-medium text-slate-100">
                      {item.name}
                    </div>
                    <div className="truncate font-mono text-[11px] text-slate-500">
                      {item.entityId}
                    </div>
                  </div>
                  <span className="ml-2 shrink-0 rounded-full border border-rose-500/30 bg-rose-500/15 px-2 py-0.5 font-mono text-[10px] font-semibold text-rose-200">
                    {item.state}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </div>

        <div className="rounded-2xl border border-slate-800/90 bg-slate-900/70 p-5">
          <div className="mb-3 flex items-center gap-2">
            <BatteryLow className="h-4 w-4 text-amber-400" />
            <h2 className="text-sm font-semibold text-slate-100">
              Alertes batteries ({lowBatteries.length})
            </h2>
          </div>
          {lowBatteries.length === 0 ? (
            <p className="text-xs text-slate-400">
              Tous les capteurs de batterie détectés sont au-dessus de 25 %.
            </p>
          ) : (
            <ul className="max-h-56 space-y-2 overflow-y-auto pr-1">
              {lowBatteries.map((bat) => (
                <li
                  key={bat.entityId}
                  className="flex items-center justify-between rounded-xl border border-slate-800 bg-slate-950/60 px-3 py-2 text-xs"
                >
                  <div className="min-w-0">
                    <div className="truncate font-medium text-slate-100">
                      {bat.name}
                    </div>
                    <div className="truncate font-mono text-[11px] text-slate-500">
                      {bat.entityId}
                    </div>
                  </div>
                  <span
                    className={`ml-2 shrink-0 rounded-full border px-2 py-0.5 font-mono text-[11px] font-semibold ${
                      bat.severity === "critical"
                        ? "border-rose-500/30 bg-rose-500/15 text-rose-200"
                        : "border-amber-500/30 bg-amber-500/15 text-amber-200"
                    }`}
                  >
                    {bat.levelPercent} %
                  </span>
                </li>
              ))}
            </ul>
          )}
        </div>
      </section>

      {/* Journal d'audit local (Activity Log) */}
      <section className="rounded-2xl border border-slate-800/90 bg-slate-900/70 p-5">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <ScrollText className="h-4 w-4 text-sky-400" />
            <h2 className="text-sm font-semibold text-slate-100">
              Journal d&apos;audit local ({filteredLogs.length} /{" "}
              {activityLogs.length})
            </h2>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <input
              type="search"
              value={logQuery}
              onChange={(e) => setLogQuery(e.target.value)}
              placeholder="Filtrer..."
              aria-label="Filtrer le journal d'audit"
              className="h-8 w-40 rounded-lg border border-slate-700 bg-slate-950 px-2.5 text-xs text-slate-100 placeholder-slate-500 outline-none focus:border-sky-500"
            />
            <select
              value={logSourceFilter}
              onChange={(e) =>
                setLogSourceFilter(e.target.value as ActivityLogSource | "all")
              }
              aria-label="Filtrer par déclencheur"
              className="h-8 rounded-lg border border-slate-700 bg-slate-950 px-2 text-xs text-slate-200 outline-none focus:border-sky-500"
            >
              <option value="all">Tous déclencheurs</option>
              {(
                Object.entries(ACTIVITY_LOG_SOURCE_LABELS) as [
                  ActivityLogSource,
                  string,
                ][]
              ).map(([key, label]) => (
                <option key={key} value={key}>
                  {label}
                </option>
              ))}
            </select>
            <select
              value={logStatusFilter}
              onChange={(e) =>
                setLogStatusFilter(e.target.value as ActivityLogStatus | "all")
              }
              aria-label="Filtrer par statut"
              className="h-8 rounded-lg border border-slate-700 bg-slate-950 px-2 text-xs text-slate-200 outline-none focus:border-sky-500"
            >
              <option value="all">Tous statuts</option>
              <option value="success">Succès</option>
              <option value="blocked">Bloqué</option>
              <option value="error">Erreur</option>
            </select>
            <button
              type="button"
              onClick={handleExportLogs}
              disabled={activityLogs.length === 0}
              className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-800/80 px-2.5 text-xs text-slate-200 transition-colors hover:border-sky-500/50 disabled:opacity-40 cursor-pointer"
            >
              <Download className="h-3.5 w-3.5" />
              Exporter
            </button>
            <button
              type="button"
              onClick={clearActivityLogs}
              disabled={activityLogs.length === 0}
              className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-rose-500/30 bg-rose-500/10 px-2.5 text-xs text-rose-200 transition-colors hover:bg-rose-500/20 disabled:opacity-40 cursor-pointer"
            >
              <Trash2 className="h-3.5 w-3.5" />
              Effacer
            </button>
          </div>
        </div>

        {filteredLogs.length === 0 ? (
          <div className="flex items-center gap-2 rounded-xl border border-slate-800 bg-slate-950/50 p-4 text-xs text-slate-400">
            <Activity className="h-4 w-4 text-slate-500" />
            <span>
              Aucune action enregistrée pour ces critères. Les clics UI,
              raccourcis, événements PC, automatisations et sondes apparaîtront
              ici automatiquement.
            </span>
          </div>
        ) : (
          <div className="max-h-80 overflow-y-auto rounded-xl border border-slate-800 bg-slate-950/60">
            <table className="w-full text-left text-xs">
              <thead className="sticky top-0 border-b border-slate-800 bg-slate-900/95 text-[11px] text-slate-400 uppercase">
                <tr>
                  <th className="px-3 py-2">Horodatage</th>
                  <th className="px-3 py-2">Déclencheur</th>
                  <th className="px-3 py-2">Action</th>
                  <th className="px-3 py-2">Cible</th>
                  <th className="px-3 py-2 text-right">Statut</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/70">
                {filteredLogs.map((entry) => (
                  <tr key={entry.id} className="hover:bg-slate-900/50">
                    <td className="px-3 py-2 font-mono text-[11px] whitespace-nowrap text-slate-400">
                      {formatShortTime(entry.timestamp)}
                    </td>
                    <td className="px-3 py-2 whitespace-nowrap">
                      <span className="rounded-md bg-slate-800 px-2 py-0.5 text-[11px] font-medium text-slate-200">
                        {ACTIVITY_LOG_SOURCE_LABELS[entry.source]}
                      </span>
                    </td>
                    <td className="px-3 py-2 text-slate-100">{entry.action}</td>
                    <td className="px-3 py-2 text-slate-300">
                      <span className="font-medium">{entry.target}</span>
                      {entry.details && (
                        <span className="ml-1.5 font-mono text-[10px] text-slate-500">
                          ({entry.details})
                        </span>
                      )}
                    </td>
                    <td className="px-3 py-2 text-right whitespace-nowrap">
                      <span
                        className={`rounded-full px-2 py-0.5 text-[10px] font-semibold ${
                          entry.status === "success"
                            ? "bg-emerald-500/15 text-emerald-300"
                            : entry.status === "blocked"
                              ? "bg-amber-500/15 text-amber-300"
                              : "bg-rose-500/15 text-rose-300"
                        }`}
                      >
                        {entry.status === "success"
                          ? "OK"
                          : entry.status === "blocked"
                            ? "Bloqué"
                            : "Erreur"}
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
