import type { ReactNode } from "react";
import { ArrowDownToLine, X } from "lucide-react";
import { useAppStore } from "../../stores/appStore";
import { Button } from "../ui/Button";
import { ToastContainer } from "../ui/ToastContainer";
import { Sidebar } from "./Sidebar";
import { TopBar } from "./TopBar";

export function AppShell({ children }: { children: ReactNode }) {
  const {
    toasts,
    dismissToast,
    updateState,
    dismissUpdateBanner,
    setActivePage,
  } = useAppStore();

  const showUpdateBanner =
    updateState.availableUpdate !== null && !updateState.bannerDismissed;

  return (
    <div className="flex h-screen w-screen overflow-hidden bg-[#090d16] text-slate-100">
      <Sidebar />
      <div className="flex min-w-0 flex-1 flex-col overflow-hidden">
        <TopBar />

        {showUpdateBanner && updateState.availableUpdate && (
          <div className="flex items-center justify-between gap-3 border-b border-sky-500/30 bg-sky-500/12 px-6 py-2 text-xs text-sky-100">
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

        <main className="min-w-0 flex-1 overflow-y-auto bg-gradient-to-b from-[#0b101d]/40 to-[#090d16] p-6">
          <div className="mx-auto flex w-full max-w-6xl flex-col gap-6">
            {children}
          </div>
        </main>
      </div>
      <ToastContainer toasts={toasts} onDismiss={dismissToast} />
    </div>
  );
}
