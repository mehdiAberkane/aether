import { Layers } from "lucide-react";
import { Card } from "../components/ui/Card";
import { StatusBadge } from "../components/ui/StatusBadge";
import { useAppStore } from "../stores/appStore";

export function GroupsPage() {
  const { portableConfig, searchQuery } = useAppStore();
  const query = searchQuery.trim().toLowerCase();
  const groups = portableConfig.groups.filter((g) =>
    query ? g.name.toLowerCase().includes(query) : true,
  );

  if (groups.length === 0) {
    return (
      <Card
        title="Groupes personnalisés multi-marques"
        subtitle="Combinez librement ampoules Govee, Yeelight, Tuya et prises Meross dans un même groupe."
      >
        <div className="flex flex-col items-center justify-center rounded-xl border border-dashed border-slate-800 bg-slate-950/40 px-6 py-12 text-center">
          <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-sky-500/10 text-sky-400">
            <Layers className="h-6 w-6" />
          </div>
          <h3 className="mt-4 text-sm font-semibold text-slate-100">
            {query
              ? `Aucun groupe ne correspond à « ${searchQuery} »`
              : "Aucun groupe configuré pour le moment"}
          </h3>
          <p className="mt-1 max-w-md text-xs text-slate-400">
            La création et le pilotage unifié des groupes seront disponibles ici
            (ou restaurés immédiatement via un import dans Paramètres).
          </p>
        </div>
      </Card>
    );
  }

  return (
    <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3">
      {groups.map((group) => (
        <Card
          key={group.id}
          title={group.name}
          action={
            <StatusBadge tone="info">
              {group.entityIds.length} appareil(s)
            </StatusBadge>
          }
        >
          <ul className="space-y-1 text-xs text-slate-400">
            {group.entityIds.map((entityId) => (
              <li key={entityId} className="truncate font-mono">
                {entityId}
              </li>
            ))}
          </ul>
        </Card>
      ))}
    </div>
  );
}
