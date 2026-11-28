import {
  ArrowDownToLine,
  CheckCircle2,
  RefreshCw,
  ShieldCheck,
  XCircle,
} from "lucide-react";
import { useAppStore } from "../stores/appStore";
import { Button } from "./ui/Button";
import { Card } from "./ui/Card";
import { StatusBadge } from "./ui/StatusBadge";

function formatMegabytes(bytes: number): string {
  return `${(bytes / (1024 * 1024)).toFixed(1)} Mo`;
}

export function UpdatesCard() {
  const { appVersion, updateState, checkForUpdates, installAvailableUpdate } =
    useAppStore();

  const isBusy =
    updateState.status === "checking" ||
    updateState.status === "downloading" ||
    updateState.status === "installing";

  const badge = (() => {
    if (updateState.availableUpdate) {
      return {
        tone: "info" as const,
        label: `v${updateState.availableUpdate.version} disponible`,
      };
    }
    if (updateState.status === "up-to-date") {
      return { tone: "success" as const, label: "À jour" };
    }
    if (updateState.status === "checking") {
      return { tone: "warning" as const, label: "Vérification..." };
    }
    return { tone: "neutral" as const, label: `v${appVersion}` };
  })();

  return (
    <Card
      title="Mises à jour de l'application"
      subtitle="Vérifiez, téléchargez et installez automatiquement les nouvelles versions signées publiées sur GitHub Releases."
      action={<StatusBadge tone={badge.tone}>{badge.label}</StatusBadge>}
    >
      <div className="flex flex-col gap-4">
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-800 bg-slate-950/60 px-4 py-3">
          <div>
            <p className="text-xs text-slate-400">Version installée</p>
            <p className="mt-0.5 font-mono text-sm font-semibold text-slate-100">
              Aether v{appVersion}
            </p>
          </div>
          <div className="flex items-center gap-1.5 text-xs text-slate-400">
            <ShieldCheck className="h-4 w-4 text-emerald-400" />
            <span>Signature cryptographique Minisign vérifiée</span>
          </div>
        </div>

        {updateState.availableUpdate && (
          <div className="flex flex-col gap-3 rounded-xl border border-sky-500/30 bg-sky-500/8 p-4">
            <div className="flex items-center justify-between gap-2">
              <p className="text-sm font-semibold text-sky-100">
                Nouvelle version v{updateState.availableUpdate.version} prête à
                être installée
              </p>
              {updateState.availableUpdate.date && (
                <span className="font-mono text-[11px] text-sky-300/80">
                  {new Date(updateState.availableUpdate.date).toLocaleDateString(
                    "fr-FR",
                  )}
                </span>
              )}
            </div>

            {updateState.availableUpdate.body && (
              <pre className="max-h-36 overflow-y-auto rounded-lg border border-slate-800/80 bg-slate-950/70 p-3 font-sans text-xs whitespace-pre-wrap text-slate-300">
                {updateState.availableUpdate.body}
              </pre>
            )}

            {(updateState.status === "downloading" ||
              updateState.status === "installing") && (
              <div className="flex flex-col gap-1.5">
                <div className="flex items-center justify-between text-xs text-sky-200">
                  <span>
                    {updateState.status === "installing"
                      ? "Installation et redémarrage..."
                      : "Téléchargement en cours..."}
                  </span>
                  <span className="font-mono">
                    {updateState.progressPercent !== null
                      ? `${updateState.progressPercent} %`
                      : formatMegabytes(updateState.downloadedBytes)}
                    {updateState.totalBytes
                      ? ` (${formatMegabytes(updateState.downloadedBytes)} / ${formatMegabytes(updateState.totalBytes)})`
                      : ""}
                  </span>
                </div>
                <div className="h-2 w-full overflow-hidden rounded-full bg-slate-800">
                  <div
                    className="h-full rounded-full bg-sky-400 transition-all duration-150"
                    style={{
                      width: `${updateState.progressPercent ?? 35}%`,
                    }}
                  />
                </div>
              </div>
            )}

            <div>
              <Button
                variant="primary"
                disabled={isBusy}
                onClick={() => void installAvailableUpdate()}
                leftIcon={<ArrowDownToLine className="h-4 w-4" />}
              >
                {updateState.status === "downloading"
                  ? "Téléchargement..."
                  : updateState.status === "installing"
                    ? "Redémarrage..."
                    : "Installer et redémarrer"}
              </Button>
            </div>
          </div>
        )}

        {updateState.status === "up-to-date" && !updateState.availableUpdate && (
          <div className="flex items-center gap-2 rounded-xl border border-emerald-500/30 bg-emerald-500/10 px-4 py-2.5 text-xs text-emerald-200">
            <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-400" />
            <span>Vous utilisez la dernière version d&apos;Aether.</span>
          </div>
        )}

        {updateState.status === "error" && updateState.error && (
          <div className="flex items-start gap-2 rounded-xl border border-rose-500/35 bg-rose-500/10 px-4 py-2.5 text-xs text-rose-200">
            <XCircle className="mt-0.5 h-4 w-4 shrink-0 text-rose-400" />
            <p className="break-words">{updateState.error}</p>
          </div>
        )}

        <div className="flex items-center gap-3">
          <Button
            variant="secondary"
            disabled={isBusy}
            onClick={() => void checkForUpdates(true)}
            leftIcon={<RefreshCw className="h-4 w-4" />}
          >
            {updateState.status === "checking"
              ? "Recherche en cours..."
              : "Rechercher des mises à jour"}
          </Button>
        </div>
      </div>
    </Card>
  );
}
