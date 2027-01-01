import { useEffect, useState } from "react";
import {
  CheckCircle2,
  Eye,
  EyeOff,
  FlaskConical,
  KeyRound,
  PlugZap,
  RefreshCw,
  Server,
  ShieldCheck,
  Trash2,
  XCircle,
} from "lucide-react";
import { testHaConnection } from "../services/haService";
import { useAppStore } from "../stores/appStore";
import { useEntitiesMap } from "../stores/entityStore";
import { useUiActions } from "../stores/uiStore";
import type { HaConnectionTestResult } from "../types/ha";
import { Button } from "./ui/Button";
import { Card } from "./ui/Card";
import { StatusBadge } from "./ui/StatusBadge";

export function HaConnectionCard() {
  const { pushToast } = useUiActions();
  const entities = useEntitiesMap();
  const {
    haStatus,
    haVersion,
    haError,
    mockMode,
    enableMockMode,
    disableMockMode,
    haCredentialsStatus,
    saveAndConnectHa,
    clearAndDisconnectHa,
    connectHa,
  } = useAppStore();

  const [url, setUrl] = useState(haCredentialsStatus.url || "http://localhost:8123");
  const [token, setToken] = useState("");
  const [showToken, setShowToken] = useState(false);
  const [busy, setBusy] = useState<"test" | "save" | "clear" | null>(null);
  const [testResult, setTestResult] = useState<HaConnectionTestResult | null>(null);
  const [testError, setTestError] = useState<string | null>(null);

  useEffect(() => {
    setUrl(haCredentialsStatus.url || "http://localhost:8123");
  }, [haCredentialsStatus.url]);

  async function handleTest() {
    setBusy("test");
    setTestResult(null);
    setTestError(null);
    try {
      const res = await testHaConnection(url, token || undefined);
      setTestResult(res);
      pushToast({
        severity: "success",
        title: "Connexion Home Assistant réussie",
        description: `${res.locationName} (v${res.version}) — ${res.entityCount} entité(s) détectée(s).`,
      });
    } catch (err: unknown) {
      const msg = String(err);
      setTestError(msg);
      pushToast({
        severity: "error",
        title: "Échec du test de connexion",
        description: msg,
      });
    } finally {
      setBusy(null);
    }
  }

  async function handleSave(event: React.FormEvent) {
    event.preventDefault();
    setBusy("save");
    setTestError(null);
    try {
      await saveAndConnectHa(url, token || undefined);
      setToken("");
      pushToast({
        severity: "success",
        title: "Identifiants enregistrés",
        description: "Connexion temps réel WebSocket lancée vers Home Assistant.",
      });
    } catch (err: unknown) {
      const msg = String(err);
      setTestError(msg);
      pushToast({
        severity: "error",
        title: "Impossible d'enregistrer les identifiants",
        description: msg,
      });
    } finally {
      setBusy(null);
    }
  }

  async function handleClear() {
    setBusy("clear");
    setTestResult(null);
    setTestError(null);
    try {
      await clearAndDisconnectHa();
      setToken("");
      pushToast({
        severity: "info",
        title: "Identifiants effacés",
        description: "Le jeton local a été supprimé et la connexion fermée.",
      });
    } catch (err: unknown) {
      pushToast({
        severity: "error",
        title: "Erreur lors de la suppression",
        description: String(err),
      });
    } finally {
      setBusy(null);
    }
  }

  const badgeTone =
    haStatus === "connected"
      ? "success"
      : haStatus === "reconnecting" || haStatus === "syncing"
        ? "warning"
        : "danger";
  const badgeLabel =
    haStatus === "connected"
      ? `Connecté${haVersion ? ` (v${haVersion})` : ""}`
      : haStatus === "syncing"
        ? "Synchronisation..."
        : haStatus === "reconnecting"
          ? "Reconnexion..."
          : "Déconnecté";

  return (
    <Card
      title="Connexion Home Assistant"
      subtitle="Renseignez l'adresse de votre serveur Home Assistant et votre jeton d'accès longue durée (stocké uniquement en local dans AppData)."
      action={
        <StatusBadge
          tone={badgeTone}
          dot
          pulse={haStatus === "reconnecting" || haStatus === "syncing"}
        >
          {badgeLabel}
        </StatusBadge>
      }
    >
      <form onSubmit={handleSave} className="flex flex-col gap-4">
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
          <div className="flex flex-col gap-1.5">
            <label
              htmlFor="ha-url"
              className="flex items-center gap-1.5 text-xs font-medium text-slate-300"
            >
              <Server className="h-3.5 w-3.5 text-sky-400" />
              <span>URL Home Assistant</span>
            </label>
            <input
              id="ha-url"
              type="url"
              required
              value={url}
              onChange={(e) => setUrl(e.target.value)}
              placeholder="http://localhost:8123"
              className="h-9 rounded-lg border border-slate-700/80 bg-slate-950/80 px-3 text-sm text-slate-100 placeholder-slate-500 outline-none transition-colors focus:border-sky-500"
            />
          </div>

          <div className="flex flex-col gap-1.5">
            <div className="flex items-center justify-between gap-2">
              <label
                htmlFor="ha-token"
                className="flex items-center gap-1.5 text-xs font-medium text-slate-300"
              >
                <KeyRound className="h-3.5 w-3.5 text-sky-400" />
                <span>Jeton d&apos;accès longue durée</span>
              </label>
              {haCredentialsStatus.hasToken && (
                <span className="font-mono text-[11px] text-emerald-300">
                  Enregistré ({haCredentialsStatus.tokenPreview})
                </span>
              )}
            </div>
            <div className="relative">
              <input
                id="ha-token"
                type={showToken ? "text" : "password"}
                value={token}
                onChange={(e) => setToken(e.target.value)}
                placeholder={
                  haCredentialsStatus.hasToken
                    ? "Laisser vide pour conserver le jeton actuel"
                    : "Collez votre jeton Home Assistant..."
                }
                autoComplete="off"
                className="h-9 w-full rounded-lg border border-slate-700/80 bg-slate-950/80 pr-9 pl-3 font-mono text-xs text-slate-100 placeholder-slate-500 outline-none transition-colors focus:border-sky-500"
              />
              <button
                type="button"
                onClick={() => setShowToken((prev) => !prev)}
                aria-label={
                  showToken ? "Masquer le jeton" : "Afficher le jeton"
                }
                className="absolute top-1/2 right-2 -translate-y-1/2 rounded-md p-1 text-slate-400 hover:bg-slate-800 hover:text-slate-200 cursor-pointer"
              >
                {showToken ? (
                  <EyeOff className="h-4 w-4" />
                ) : (
                  <Eye className="h-4 w-4" />
                )}
              </button>
            </div>
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2.5">
            <Button
              type="submit"
              variant="primary"
              disabled={busy !== null}
              leftIcon={<PlugZap className="h-4 w-4" />}
            >
              {busy === "save"
                ? "Enregistrement..."
                : "Enregistrer et connecter"}
            </Button>

            <Button
              type="button"
              variant="secondary"
              disabled={busy !== null}
              onClick={handleTest}
              leftIcon={<RefreshCw className="h-4 w-4" />}
            >
              {busy === "test" ? "Test en cours..." : "Tester la connexion"}
            </Button>

            {haCredentialsStatus.hasToken && haStatus !== "connected" && (
              <Button
                type="button"
                variant="ghost"
                disabled={busy !== null}
                onClick={() => void connectHa()}
              >
                Reconnecter
              </Button>
            )}

            {haCredentialsStatus.hasToken && (
              <Button
                type="button"
                variant="danger"
                disabled={busy !== null}
                onClick={handleClear}
                leftIcon={<Trash2 className="h-4 w-4" />}
              >
                Effacer le jeton
              </Button>
            )}
          </div>

          <div className="flex items-center gap-1.5 text-xs text-slate-400">
            <ShieldCheck className="h-4 w-4 text-emerald-400" />
            <span>Stocké uniquement dans votre dossier AppData local</span>
          </div>
        </div>

        {testResult && (
          <div className="flex items-start gap-2.5 rounded-xl border border-emerald-500/30 bg-emerald-500/10 px-4 py-3 text-xs text-emerald-200">
            <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-400" />
            <div>
              <p className="font-semibold text-emerald-100">
                Connexion validée : {testResult.locationName} (Home Assistant{" "}
                {testResult.version})
              </p>
              <p className="mt-0.5 text-emerald-200/90">
                {testResult.entityCount} entité(s) détectée(s) sur{" "}
                <span className="font-mono">{testResult.url}</span>.
              </p>
            </div>
          </div>
        )}

        {(testError || haError) && (
          <div className="flex items-start gap-2.5 rounded-xl border border-rose-500/35 bg-rose-500/10 px-4 py-3 text-xs text-rose-200">
            <XCircle className="mt-0.5 h-4 w-4 shrink-0 text-rose-400" />
            <p className="break-words">{testError ?? haError}</p>
          </div>
        )}

        {haStatus === "connected" && (
          <div className="flex items-center justify-between rounded-xl border border-slate-800 bg-slate-950/60 px-4 py-2.5 text-xs text-slate-300">
            <span>
              {mockMode
                ? "Simulateur hors-ligne actif — "
                : "Flux WebSocket temps réel actif — "}
              <strong className="text-slate-100">
                {Object.keys(entities).length}
              </strong>{" "}
              entité(s) synchronisée(s)
            </span>
            <span className="font-mono text-slate-400">
              {mockMode ? "mock_sandbox" : "state_changed"}
            </span>
          </div>
        )}

        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-violet-500/25 bg-violet-500/8 px-4 py-3">
          <div className="min-w-0">
            <p className="flex items-center gap-1.5 text-xs font-semibold text-violet-200">
              <FlaskConical className="h-3.5 w-3.5 text-violet-300" />
              <span>Mode Bac à sable (Simulateur Domotique hors-ligne)</span>
            </p>
            <p className="mt-0.5 text-[11px] text-slate-400">
              Charge un parc virtuel interactif (Govee, Yeelight, Meross avec
              puissance simulée, SwitchBot) sans lancer Docker ni toucher vos
              vrais appareils.
            </p>
          </div>
          {mockMode ? (
            <Button
              type="button"
              variant="secondary"
              size="sm"
              onClick={() => void disableMockMode(haCredentialsStatus.hasToken)}
            >
              Quitter le bac à sable
            </Button>
          ) : (
            <Button
              type="button"
              variant="secondary"
              size="sm"
              onClick={enableMockMode}
              leftIcon={<FlaskConical className="h-3.5 w-3.5 text-violet-300" />}
            >
              Activer le bac à sable
            </Button>
          )}
        </div>
      </form>
    </Card>
  );
}
