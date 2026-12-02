import { Sparkles, Zap } from "lucide-react";
import { PcContextCard } from "../components/pc/PcContextCard";
import { Card } from "../components/ui/Card";
import { StatusBadge } from "../components/ui/StatusBadge";
import { useAppStore } from "../stores/appStore";

export function AutomationsPage() {
  const { portableConfig, searchQuery } = useAppStore();
  const query = searchQuery.trim().toLowerCase();

  const scenes = portableConfig.scenes.filter((s) =>
    query ? s.name.toLowerCase().includes(query) : true,
  );
  const automations = portableConfig.automations.filter((a) =>
    query ? a.name.toLowerCase().includes(query) : true,
  );

  return (
    <div className="space-y-6">
      <PcContextCard />

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
      <Card
        title="Scènes d'ambiance"
        subtitle="Capturez et appliquez l'état de plusieurs appareils en un clic."
        action={<StatusBadge tone="info">{scenes.length}</StatusBadge>}
      >
        {scenes.length === 0 ? (
          <div className="flex flex-col items-center justify-center rounded-xl border border-dashed border-slate-800 bg-slate-950/40 px-6 py-10 text-center">
            <Sparkles className="h-6 w-6 text-violet-400" />
            <p className="mt-3 text-sm font-medium text-slate-200">
              Aucune scène enregistrée
            </p>
            <p className="mt-1 text-xs text-slate-400">
              Vos scènes d&apos;ambiance apparaîtront ici dès leur création ou
              importation.
            </p>
          </div>
        ) : (
          <ul className="space-y-2.5">
            {scenes.map((scene) => (
              <li
                key={scene.id}
                className="flex items-center justify-between rounded-xl border border-slate-800 bg-slate-950/60 px-3.5 py-2.5"
              >
                <span className="truncate text-sm font-medium text-slate-100">
                  {scene.name}
                </span>
                <StatusBadge tone="neutral">
                  {scene.actions.length} action(s)
                </StatusBadge>
              </li>
            ))}
          </ul>
        )}
      </Card>

      <Card
        title="Logiques & Automatisations"
        subtitle="Règles visuelles Quand / Si / Alors basées sur l'heure, vos appareils ou Windows."
        action={<StatusBadge tone="info">{automations.length}</StatusBadge>}
      >
        {automations.length === 0 ? (
          <div className="flex flex-col items-center justify-center rounded-xl border border-dashed border-slate-800 bg-slate-950/40 px-6 py-10 text-center">
            <Zap className="h-6 w-6 text-amber-400" />
            <p className="mt-3 text-sm font-medium text-slate-200">
              Aucune règle configurée
            </p>
            <p className="mt-1 text-xs text-slate-400">
              Créez des déclencheurs horaires, d&apos;état ou liés à votre PC
              Windows.
            </p>
          </div>
        ) : (
          <ul className="space-y-2.5">
            {automations.map((rule) => (
              <li
                key={rule.id}
                className="flex items-center justify-between rounded-xl border border-slate-800 bg-slate-950/60 px-3.5 py-2.5"
              >
                <div className="min-w-0">
                  <p className="truncate text-sm font-medium text-slate-100">
                    {rule.name}
                  </p>
                  <p className="text-xs text-slate-400">
                    Déclencheur : {rule.trigger.kind}
                  </p>
                </div>
                <StatusBadge tone={rule.enabled ? "success" : "neutral"} dot>
                  {rule.enabled ? "Active" : "Inactive"}
                </StatusBadge>
              </li>
            ))}
          </ul>
        )}
      </Card>
      </div>
    </div>
  );
}
