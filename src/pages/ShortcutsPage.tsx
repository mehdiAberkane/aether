import { Keyboard } from "lucide-react";
import { Card } from "../components/ui/Card";
import { StatusBadge } from "../components/ui/StatusBadge";
import { useAppStore } from "../stores/appStore";

export function ShortcutsPage() {
  const { portableConfig, searchQuery } = useAppStore();
  const query = searchQuery.trim().toLowerCase();
  const shortcuts = portableConfig.shortcuts.filter((sc) =>
    query
      ? sc.accelerator.toLowerCase().includes(query) ||
        sc.actionType.toLowerCase().includes(query)
      : true,
  );

  return (
    <Card
      title="Raccourcis clavier globaux"
      subtitle="Pilotez vos lumières, prises, groupes ou scènes sans quitter votre application ou jeu."
      action={<StatusBadge tone="info">{shortcuts.length} configuré(s)</StatusBadge>}
    >
      {shortcuts.length === 0 ? (
        <div className="flex flex-col items-center justify-center rounded-xl border border-dashed border-slate-800 bg-slate-950/40 px-6 py-12 text-center">
          <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-emerald-500/10 text-emerald-400">
            <Keyboard className="h-6 w-6" />
          </div>
          <h3 className="mt-4 text-sm font-semibold text-slate-100">
            {query
              ? `Aucun raccourci ne correspond à « ${searchQuery} »`
              : "Aucun raccourci clavier enregistré"}
          </h3>
          <p className="mt-1 max-w-md text-xs text-slate-400">
            Associez prochainement des combinaisons globales Windows (ex.{" "}
            <kbd className="rounded border border-slate-700 bg-slate-800 px-1.5 py-0.5 font-mono text-[11px] text-slate-200">
              Ctrl+Alt+L
            </kbd>
            ) à vos actions favorites.
          </p>
        </div>
      ) : (
        <ul className="space-y-2.5">
          {shortcuts.map((sc) => (
            <li
              key={sc.id}
              className="flex items-center justify-between gap-4 rounded-xl border border-slate-800 bg-slate-950/60 px-4 py-3"
            >
              <div className="flex items-center gap-3 min-w-0">
                <kbd className="rounded-lg border border-slate-700 bg-slate-800 px-2.5 py-1 font-mono text-xs font-semibold text-sky-300">
                  {sc.accelerator}
                </kbd>
                <div className="min-w-0">
                  <p className="truncate text-sm font-medium text-slate-100">
                    {sc.actionType}
                  </p>
                  {sc.targetId && (
                    <p className="truncate font-mono text-xs text-slate-400">
                      {sc.targetId}
                    </p>
                  )}
                </div>
              </div>
              <StatusBadge tone={sc.enabled ? "success" : "neutral"} dot>
                {sc.enabled ? "Actif" : "Désactivé"}
              </StatusBadge>
            </li>
          ))}
        </ul>
      )}
    </Card>
  );
}
