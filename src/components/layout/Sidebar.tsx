import {
  Keyboard,
  Layers,
  LayoutDashboard,
  Settings,
  ShieldCheck,
  Zap,
  type LucideIcon,
} from "lucide-react";
import { useAppStore } from "../../stores/appStore";
import { useUiStore } from "../../stores/uiStore";
import type { NavPageId } from "../../types/navigation";

interface NavItem {
  id: NavPageId;
  label: string;
  icon: LucideIcon;
  count?: number;
}

export function Sidebar() {
  const { activePage, setActivePage } = useUiStore();
  const { portableConfig, appVersion, updateState } = useAppStore();

  const items: NavItem[] = [
    {
      id: "dashboard",
      label: "Tableau de bord",
      icon: LayoutDashboard,
    },
    {
      id: "groups",
      label: "Groupes",
      icon: Layers,
      count: portableConfig.groups.length,
    },
    {
      id: "automations",
      label: "Scènes & Logiques",
      icon: Zap,
      count: portableConfig.scenes.length + portableConfig.automations.length,
    },
    {
      id: "shortcuts",
      label: "Raccourcis",
      icon: Keyboard,
      count: portableConfig.shortcuts.length,
    },
    {
      id: "watchtower",
      label: "Watchtower",
      icon: ShieldCheck,
    },
    {
      id: "settings",
      label: "Paramètres",
      icon: Settings,
    },
  ];

  return (
    <aside className="flex w-60 shrink-0 flex-col border-r border-slate-800/90 bg-[#0c1220] select-none">
      <div className="flex h-16 items-center gap-3 border-b border-slate-800/80 px-5">
        <img
          src="/aether-icon.png"
          alt="Logo Aether"
          className="h-9 w-9 shrink-0 rounded-xl shadow-md shadow-sky-500/20"
        />
        <div className="min-w-0">
          <div className="text-base font-bold tracking-tight text-slate-50">
            Aether
          </div>
          <div className="truncate text-[11px] font-medium text-slate-400">
            Domotique Windows
          </div>
        </div>
      </div>

      <nav className="flex flex-1 flex-col gap-1 p-3" aria-label="Navigation principale">
        {items.map((item) => {
          const Icon = item.icon;
          const isActive = activePage === item.id;

          return (
            <button
              key={item.id}
              type="button"
              onClick={() => setActivePage(item.id)}
              aria-current={isActive ? "page" : undefined}
              className={`group flex w-full items-center justify-between rounded-xl px-3 py-2.5 text-sm font-medium transition-colors cursor-pointer ${
                isActive
                  ? "bg-sky-500/15 text-sky-200 ring-1 ring-inset ring-sky-400/30"
                  : "text-slate-400 hover:bg-slate-800/70 hover:text-slate-100"
              }`}
            >
              <span className="flex min-w-0 items-center gap-3">
                <Icon
                  className={`h-4 w-4 shrink-0 ${
                    isActive
                      ? "text-sky-400"
                      : "text-slate-500 group-hover:text-slate-300"
                  }`}
                />
                <span className="truncate">{item.label}</span>
              </span>
              {item.count !== undefined && item.count > 0 && (
                <span
                  className={`ml-2 rounded-full px-2 py-0.5 text-[11px] font-semibold ${
                    isActive
                      ? "bg-sky-400/20 text-sky-200"
                      : "bg-slate-800 text-slate-400"
                  }`}
                >
                  {item.count}
                </span>
              )}
              {item.id === "settings" && updateState.availableUpdate && (
                <span
                  className="ml-2 h-2 w-2 shrink-0 rounded-full bg-sky-400"
                  title={`Mise à jour v${updateState.availableUpdate.version} disponible`}
                />
              )}
            </button>
          );
        })}
      </nav>

      <div className="border-t border-slate-800/80 px-4 py-3.5">
        <div className="flex items-center justify-between text-xs text-slate-500">
          <span>Aether Desktop</span>
          <span className="font-mono text-slate-400">v{appVersion}</span>
        </div>
        <p className="mt-1 truncate text-[11px] text-slate-500">
          {portableConfig.homeAssistantUrl || "Home Assistant non configuré"}
        </p>
      </div>
    </aside>
  );
}
