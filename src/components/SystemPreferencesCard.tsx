import { useEffect, useState } from "react";
import { AppWindow, MonitorUp } from "lucide-react";
import {
  getSystemSettings,
  setAutostartEnabled,
  setMinimizeToTray,
  type SystemSettings,
} from "../services/systemService";
import { useAppStore } from "../stores/appStore";
import { useUiActions } from "../stores/uiStore";
import { isTauriRuntime } from "../utils/runtime";
import { Card } from "./ui/Card";
import { StatusBadge } from "./ui/StatusBadge";

export function SystemPreferencesCard() {
  const { pushToast } = useUiActions();
  const { setPortableConfig, portableConfig } = useAppStore();
  const [settings, setSettings] = useState<SystemSettings>({
    minimizeToTray: true,
    autostartEnabled: false,
  });
  const [busyField, setBusyField] = useState<"tray" | "autostart" | null>(null);

  useEffect(() => {
    if (!isTauriRuntime()) return;
    let active = true;
    getSystemSettings()
      .then((loaded) => {
        if (active) setSettings(loaded);
      })
      .catch((err: unknown) => {
        if (active) {
          pushToast({
            severity: "error",
            title: "Préférences système indisponibles",
            description: String(err),
          });
        }
      });
    return () => {
      active = false;
    };
  }, [pushToast]);

  async function handleToggleMinimizeToTray() {
    if (!isTauriRuntime()) return;
    const next = !settings.minimizeToTray;
    setBusyField("tray");
    try {
      const updated = await setMinimizeToTray(next);
      setSettings(updated);
      setPortableConfig({
        ...portableConfig,
        system: { minimizeToTray: updated.minimizeToTray },
      });
      pushToast({
        severity: "success",
        title: updated.minimizeToTray
          ? "Réduction dans la barre système activée"
          : "Fermeture complète activée",
        description: updated.minimizeToTray
          ? "Fermer la fenêtre gardera Aether actif dans la zone de notification."
          : "Fermer la fenêtre quittera complètement Aether.",
      });
    } catch (err: unknown) {
      pushToast({
        severity: "error",
        title: "Impossible de modifier l'option barre système",
        description: String(err),
      });
    } finally {
      setBusyField(null);
    }
  }

  async function handleToggleAutostart() {
    if (!isTauriRuntime()) return;
    const next = !settings.autostartEnabled;
    setBusyField("autostart");
    try {
      const updated = await setAutostartEnabled(next);
      setSettings(updated);
      pushToast({
        severity: "success",
        title: updated.autostartEnabled
          ? "Démarrage avec Windows activé"
          : "Démarrage avec Windows désactivé",
      });
    } catch (err: unknown) {
      pushToast({
        severity: "error",
        title: "Impossible de modifier le démarrage automatique",
        description: String(err),
      });
    } finally {
      setBusyField(null);
    }
  }

  return (
    <Card
      title="Intégration Windows & barre système"
      subtitle="Contrôlez la présence discrète d'Aether dans la zone de notification et son lancement automatique."
      action={<StatusBadge tone="info">Windows</StatusBadge>}
    >
      <div className="flex flex-col divide-y divide-slate-800/80">
        <div className="flex items-center justify-between gap-4 py-3 first:pt-0">
          <div className="flex items-start gap-3">
            <div className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-slate-800 bg-slate-950/70 text-sky-400">
              <AppWindow className="h-4 w-4" />
            </div>
            <div>
              <p className="text-sm font-medium text-slate-100">
                Réduire dans la barre système à la fermeture
              </p>
              <p className="mt-0.5 text-xs text-slate-400">
                Au lieu de quitter, la fenêtre se masque dans la zone de
                notification (clic gauche sur l&apos;icône pour la rouvrir, clic
                droit pour le menu rapide ou Quitter).
              </p>
            </div>
          </div>

          <button
            type="button"
            role="switch"
            aria-checked={settings.minimizeToTray}
            aria-label="Réduire dans la barre système à la fermeture"
            disabled={busyField !== null}
            onClick={() => void handleToggleMinimizeToTray()}
            className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full border transition-colors cursor-pointer disabled:opacity-50 ${
              settings.minimizeToTray
                ? "border-sky-400/60 bg-sky-500"
                : "border-slate-700 bg-slate-800"
            }`}
          >
            <span
              className={`inline-block h-4 w-4 transform rounded-full bg-white shadow transition-transform ${
                settings.minimizeToTray ? "translate-x-5.5" : "translate-x-1"
              }`}
            />
          </button>
        </div>

        <div className="flex items-center justify-between gap-4 py-3 last:pb-0">
          <div className="flex items-start gap-3">
            <div className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-slate-800 bg-slate-950/70 text-emerald-400">
              <MonitorUp className="h-4 w-4" />
            </div>
            <div>
              <p className="text-sm font-medium text-slate-100">
                Lancer Aether au démarrage de Windows
              </p>
              <p className="mt-0.5 text-xs text-slate-400">
                Démarre automatiquement Aether à l&apos;ouverture de votre
                session Windows afin que vos raccourcis et automatisations
                soient prêts immédiatement.
              </p>
            </div>
          </div>

          <button
            type="button"
            role="switch"
            aria-checked={settings.autostartEnabled}
            aria-label="Lancer Aether au démarrage de Windows"
            disabled={busyField !== null}
            onClick={() => void handleToggleAutostart()}
            className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full border transition-colors cursor-pointer disabled:opacity-50 ${
              settings.autostartEnabled
                ? "border-emerald-400/60 bg-emerald-500"
                : "border-slate-700 bg-slate-800"
            }`}
          >
            <span
              className={`inline-block h-4 w-4 transform rounded-full bg-white shadow transition-transform ${
                settings.autostartEnabled ? "translate-x-5.5" : "translate-x-1"
              }`}
            />
          </button>
        </div>
      </div>
    </Card>
  );
}
