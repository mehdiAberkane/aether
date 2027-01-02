import type { ReactNode } from "react";
import { AlertTriangle, ArrowDownToLine, FlaskConical, RotateCcw, RefreshCw, Trash2, X } from "lucide-react";
import { useAppStore } from "../../stores/appStore";
import { useUiStore } from "../../stores/uiStore";
import { resolveAppearance } from "../../utils/appearance";
import { Button } from "../ui/Button";
import { ToastContainer } from "../ui/ToastContainer";
import { Sidebar } from "./Sidebar";
import { TopBar } from "./TopBar";

export function AppShell({ children }: { children: ReactNode }) {
  const { toasts, dismissToast, setActivePage } = useUiStore();
  const {
    updateState,
    dismissUpdateBanner,
    portableConfig,
    wallpaperDataUrl,
    mockMode,
    disableMockMode,
    configLoadError,
    configBackupAvailable,
    retryLoadPortableConfig,
    restorePortableConfigBackup,
    resetCorruptPortableConfig,
  } = useAppStore();

  const appearance = resolveAppearance(portableConfig.appearance);
  const showUpdateBanner =
    updateState.availableUpdate !== null && !updateState.bannerDismissed;

  return (
    <div
      className="relative flex h-screen w-screen overflow-hidden text-slate-100"
      style={{ backgroundColor: appearance.backgroundColor }}
    >
      {wallpaperDataUrl && (
        <>
          <div
            aria-hidden="true"
            className="pointer-events-none fixed inset-0 z-0 bg-cover bg-center bg-no-repeat"
            style={{ backgroundImage: `url("${wallpaperDataUrl}")` }}
          />
          <div
            aria-hidden="true"
            className="pointer-events-none fixed inset-0 z-0 transition-opacity duration-150"
            style={{
              backgroundColor: "#000000",
              opacity: appearance.wallpaperDarkness / 100,
            }}
          />
        </>
      )}

      <div className="relative z-10 flex h-full w-full overflow-hidden">
        <Sidebar />
        <div className="flex min-w-0 flex-1 flex-col overflow-hidden">
          <TopBar />

          {configLoadError && (
            <div
              role="alert"
              className="flex flex-wrap items-center justify-between gap-3 border-b border-rose-500/40 bg-rose-950/85 px-6 py-3 text-xs text-rose-100 backdrop-blur-sm"
            >
              <div className="flex min-w-0 items-start gap-2.5">
                <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-rose-400" />
                <div className="min-w-0">
                  <div className="font-semibold text-rose-50">
                    Configuration locale illisible — sauvegarde bloquée pour éviter toute perte
                  </div>
                  <p className="mt-0.5 break-words text-rose-200/90">
                    {configLoadError}
                  </p>
                </div>
              </div>
              <div className="flex shrink-0 flex-wrap items-center gap-2">
                <Button
                  variant="secondary"
                  size="sm"
                  onClick={() => void retryLoadPortableConfig()}
                >
                  <RefreshCw className="h-3.5 w-3.5" />
                  Réessayer
                </Button>
                {configBackupAvailable && (
                  <Button
                    variant="primary"
                    size="sm"
                    onClick={() => void restorePortableConfigBackup()}
                  >
                    <RotateCcw className="h-3.5 w-3.5" />
                    Restaurer la copie (.bak)
                  </Button>
                )}
                <Button
                  variant="danger"
                  size="sm"
                  onClick={() => void resetCorruptPortableConfig()}
                >
                  <Trash2 className="h-3.5 w-3.5" />
                  Repartir de zéro
                </Button>
              </div>
            </div>
          )}

          {mockMode && (
            <div className="flex items-center justify-between gap-3 border-b border-violet-500/35 bg-violet-500/15 px-6 py-2 text-xs text-violet-100 backdrop-blur-sm">
              <div className="flex min-w-0 items-center gap-2">
                <FlaskConical className="h-4 w-4 shrink-0 text-violet-300" />
                <span className="truncate">
                  <strong>Mode Bac à sable actif</strong> — Parc virtuel Govee,
                  Yeelight, Meross &amp; SwitchBot (aucune commande envoyée à un
                  vrai Home Assistant).
                </span>
              </div>
              <Button
                variant="secondary"
                size="sm"
                onClick={() => void disableMockMode(false)}
              >
                Quitter le bac à sable
              </Button>
            </div>
          )}

          {showUpdateBanner && updateState.availableUpdate && (
            <div className="flex items-center justify-between gap-3 border-b border-sky-500/30 bg-sky-500/12 px-6 py-2 text-xs text-sky-100 backdrop-blur-sm">
              <div className="flex min-w-0 items-center gap-2">
                <ArrowDownToLine className="h-4 w-4 shrink-0 text-sky-400" />
                <span className="truncate">
                  Nouvelle version{" "}
                  <strong>v{updateState.availableUpdate.version}</strong>{" "}
                  disponible (version actuelle : v
                  {updateState.availableUpdate.currentVersion}).
                </span>
              </div>
              <div className="flex shrink-0 items-center gap-2">
                <Button
                  variant="primary"
                  size="sm"
                  onClick={() => setActivePage("settings")}
                >
                  Voir dans Paramètres
                </Button>
                <button
                  type="button"
                  onClick={dismissUpdateBanner}
                  aria-label="Masquer le bandeau de mise à jour"
                  className="rounded-md p-1 text-sky-200/80 hover:bg-sky-500/20 hover:text-white cursor-pointer"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              </div>
            </div>
          )}

          <main
            className={`min-w-0 flex-1 overflow-y-auto p-6 ${
              wallpaperDataUrl
                ? "bg-transparent"
                : "bg-gradient-to-b from-slate-900/30 to-transparent"
            }`}
          >
            <div className="mx-auto flex w-full max-w-6xl flex-col gap-6">
              {children}
            </div>
          </main>
        </div>
      </div>
      <ToastContainer toasts={toasts} onDismiss={dismissToast} />
    </div>
  );
}
