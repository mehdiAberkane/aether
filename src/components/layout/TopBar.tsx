import { useEffect, useRef } from "react";
import { Search, Timer, X } from "lucide-react";
import { useAppStore } from "../../stores/appStore";
import { useUiStore } from "../../stores/uiStore";
import type { HaConnectionStatus, NavPageId } from "../../types/navigation";
import { formatCountdown } from "../../utils/focusTimer";
import { StatusBadge, type BadgeTone } from "../ui/StatusBadge";

const PAGE_TITLES: Record<NavPageId, { title: string; subtitle: string }> = {
  dashboard: {
    title: "Tableau de bord",
    subtitle: "Vue d'ensemble et pilotage de vos appareils connectés",
  },
  groups: {
    title: "Groupes",
    subtitle: "Regroupez et pilotez plusieurs marques d'un seul geste",
  },
  automations: {
    title: "Scènes & Logiques",
    subtitle: "Créez des ambiances et des automatisations sur mesure",
  },
  shortcuts: {
    title: "Raccourcis clavier",
    subtitle: "Déclenchez vos actions depuis n'importe où sous Windows",
  },
  watchtower: {
    title: "Aether Watchtower",
    subtitle: "Santé du parc IoT, cybersécurité locale et journal d'audit",
  },
  settings: {
    title: "Paramètres",
    subtitle: "Connexion Home Assistant, sauvegarde portable et préférences",
  },
};

const STATUS_META: Record<
  HaConnectionStatus,
  { label: string; tone: BadgeTone; pulse: boolean }
> = {
  connected: { label: "Home Assistant connecté", tone: "success", pulse: false },
  syncing: { label: "Synchronisation Home Assistant...", tone: "warning", pulse: true },
  reconnecting: { label: "Reconnexion en cours...", tone: "warning", pulse: true },
  disconnected: { label: "Home Assistant déconnecté", tone: "danger", pulse: false },
};

export function TopBar() {
  const { activePage, setActivePage, searchQuery, setSearchQuery } =
    useUiStore();
  const { haStatus, focusSession } = useAppStore();
  const searchInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    function handleKeyDown(event: KeyboardEvent) {
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "k") {
        // Ne pas intercepter Ctrl+K lorsqu'une boîte de dialogue modale est ouverte.
        if (document.querySelector('[role="dialog"][aria-modal="true"]')) {
          return;
        }
        event.preventDefault();
        searchInputRef.current?.focus();
      }
    }
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, []);

  const pageMeta = PAGE_TITLES[activePage];
  const statusMeta = STATUS_META[haStatus];

  return (
    <header className="flex h-16 shrink-0 items-center justify-between gap-4 border-b border-slate-800/90 bg-[#0b101d]/95 px-6 backdrop-blur-md">
      <div className="min-w-0">
        <h1 className="truncate text-lg font-semibold tracking-tight text-slate-50">
          {pageMeta.title}
        </h1>
        <p className="truncate text-xs text-slate-400">{pageMeta.subtitle}</p>
      </div>

      <div className="flex shrink-0 items-center gap-3">
        {focusSession.phase !== "idle" && (
          <button
            type="button"
            onClick={() => setActivePage("dashboard")}
            title="Voir le minuteur Focus / Pomodoro"
            className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1 font-mono text-xs font-semibold transition-colors cursor-pointer ${
              focusSession.phase === "break"
                ? "border-emerald-400/40 bg-emerald-500/15 text-emerald-200 hover:bg-emerald-500/25"
                : "border-sky-400/40 bg-sky-500/15 text-sky-200 hover:bg-sky-500/25"
            }`}
          >
            <Timer className="h-3.5 w-3.5" />
            <span>
              {focusSession.phase === "break" ? "Pause" : "Focus"}{" "}
              {formatCountdown(focusSession.remainingSeconds)}
            </span>
          </button>
        )}

        <div className="relative w-64 max-w-[32vw]">
          <Search className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-slate-500" />
          <input
            ref={searchInputRef}
            type="search"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Rechercher un appareil... (Ctrl+K)"
            aria-label="Recherche rapide"
            className="h-9 w-full rounded-xl border border-slate-800 bg-slate-900/90 pr-8 pl-9 text-xs text-slate-100 placeholder-slate-500 outline-none transition-colors focus:border-sky-500/60 focus:bg-slate-900"
          />
          {searchQuery && (
            <button
              type="button"
              onClick={() => setSearchQuery("")}
              aria-label="Effacer la recherche"
              className="absolute top-1/2 right-2 -translate-y-1/2 rounded-md p-1 text-slate-400 hover:bg-slate-800 hover:text-slate-200 cursor-pointer"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          )}
        </div>

        <button
          type="button"
          onClick={() => setActivePage("settings")}
          title="Configurer la connexion Home Assistant"
          className="cursor-pointer rounded-full focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400/70"
        >
          <StatusBadge tone={statusMeta.tone} dot pulse={statusMeta.pulse}>
            {statusMeta.label}
          </StatusBadge>
        </button>
      </div>
    </header>
  );
}
