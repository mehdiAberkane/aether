import { useMemo, useState } from "react";
import {
  ArrowRight,
  Cpu,
  Home,
  Layers,
  Lightbulb,
  PlugZap,
  Power,
  Zap,
} from "lucide-react";
import { Button } from "../components/ui/Button";
import { Card } from "../components/ui/Card";
import { Modal } from "../components/ui/Modal";
import { StatusBadge } from "../components/ui/StatusBadge";
import { useAppStore } from "../stores/appStore";

export function DashboardPage() {
  const {
    setActivePage,
    portableConfig,
    haStatus,
    haVersion,
    entities,
    areas,
    searchQuery,
    callService,
  } = useAppStore();
  const [guideOpen, setGuideOpen] = useState(false);
  const [togglingId, setTogglingId] = useState<string | null>(null);

  const entityList = useMemo(() => Object.values(entities), [entities]);
  const controllableEntities = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return entityList
      .filter((e) => {
        const domain = e.entity_id.split(".")[0];
        if (domain !== "light" && domain !== "switch") return false;
        if (!q) return true;
        const name = (e.attributes.friendly_name ?? e.entity_id).toLowerCase();
        return name.includes(q) || e.entity_id.toLowerCase().includes(q);
      })
      .sort((a, b) => {
        if (a.state === "on" && b.state !== "on") return -1;
        if (a.state !== "on" && b.state === "on") return 1;
        const na = a.attributes.friendly_name ?? a.entity_id;
        const nb = b.attributes.friendly_name ?? b.entity_id;
        return na.localeCompare(nb);
      });
  }, [entityList, searchQuery]);

  const activeCount = useMemo(
    () => controllableEntities.filter((e) => e.state === "on").length,
    [controllableEntities],
  );

  const summaryCards = [
    {
      label: "Entités synchronisées",
      value: entityList.length,
      icon: Cpu,
      accent: "text-sky-400 bg-sky-500/10 border-sky-500/20",
    },
    {
      label: "Lumières / Prises allumées",
      value: activeCount,
      icon: Lightbulb,
      accent: "text-amber-400 bg-amber-500/10 border-amber-500/20",
    },
    {
      label: "Pièces détectées",
      value: Object.keys(areas).length,
      icon: Home,
      accent: "text-emerald-400 bg-emerald-500/10 border-emerald-500/20",
    },
    {
      label: "Groupes & Automatisations",
      value:
        portableConfig.groups.length +
        portableConfig.scenes.length +
        portableConfig.automations.length,
      icon: Layers,
      accent: "text-violet-400 bg-violet-500/10 border-violet-500/20",
    },
  ];

  async function handleQuickToggle(entityId: string) {
    const domain = entityId.split(".")[0];
    setTogglingId(entityId);
    try {
      await callService(domain, "toggle", { entity_id: entityId });
    } catch {
      // Le toast d'erreur est déjà affiché par callService.
    } finally {
      setTogglingId(null);
    }
  }

  return (
    <>
      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        {summaryCards.map((item) => {
          const Icon = item.icon;
          return (
            <Card key={item.label} className="p-4">
              <div className="flex items-center justify-between gap-3">
                <div>
                  <p className="text-xs font-medium text-slate-400">
                    {item.label}
                  </p>
                  <p className="mt-1.5 text-2xl font-bold text-slate-50">
                    {item.value}
                  </p>
                </div>
                <div
                  className={`flex h-10 w-10 items-center justify-center rounded-xl border ${item.accent}`}
                >
                  <Icon className="h-5 w-5" />
                </div>
              </div>
            </Card>
          );
        })}
      </div>

      {haStatus !== "connected" ? (
        <Card
          title="Connecter Home Assistant"
          subtitle="Reliez Aether à votre instance Home Assistant locale pour piloter toutes vos marques en temps réel."
          action={
            <StatusBadge
              tone={haStatus === "reconnecting" ? "warning" : "danger"}
              dot
              pulse={haStatus === "reconnecting"}
            >
              {haStatus === "reconnecting" ? "Reconnexion..." : "Non connecté"}
            </StatusBadge>
          }
        >
          <div className="flex flex-col gap-4">
            <div className="rounded-xl border border-slate-800 bg-slate-950/60 p-4 text-sm text-slate-300">
              <div className="flex items-center gap-2 font-medium text-slate-100">
                <PlugZap className="h-4 w-4 text-sky-400" />
                <span>Instance configurée</span>
              </div>
              <p className="mt-1 font-mono text-xs text-slate-400">
                {portableConfig.homeAssistantUrl || "http://localhost:8123"}
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2.5">
              <Button
                variant="primary"
                onClick={() => setActivePage("settings")}
                leftIcon={<ArrowRight className="h-4 w-4" />}
              >
                Configurer dans Paramètres
              </Button>
              <Button variant="secondary" onClick={() => setGuideOpen(true)}>
                Guide rapide
              </Button>
            </div>
          </div>
        </Card>
      ) : (
        <Card
          title="Appareils pilotables (temps réel)"
          subtitle={`Home Assistant ${haVersion ? `v${haVersion}` : ""} synchronisé via WebSocket — cliquez sur un appareil pour tester le pilotage REST.`}
          action={
            <StatusBadge tone="success" dot>
              {controllableEntities.length} lumière(s) / prise(s)
            </StatusBadge>
          }
        >
          {controllableEntities.length === 0 ? (
            <div className="flex flex-col items-center justify-center rounded-xl border border-dashed border-slate-800 bg-slate-950/40 px-6 py-10 text-center">
              <Zap className="h-6 w-6 text-sky-400" />
              <p className="mt-3 text-sm font-medium text-slate-200">
                {searchQuery
                  ? `Aucun appareil ne correspond à « ${searchQuery} »`
                  : "Aucune lumière ou prise détectée pour le moment"}
              </p>
              <p className="mt-1 text-xs text-slate-400">
                Ajoutez vos intégrations (Tuya, Govee, Yeelight, Meross…) dans
                Home Assistant pour les voir apparaître instantanément ici.
              </p>
            </div>
          ) : (
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {controllableEntities.slice(0, 12).map((entity) => {
                const isOn = entity.state === "on";
                const isUnavailable = entity.state === "unavailable";
                const label = entity.attributes.friendly_name ?? entity.entity_id;

                return (
                  <button
                    key={entity.entity_id}
                    type="button"
                    disabled={isUnavailable || togglingId === entity.entity_id}
                    onClick={() => void handleQuickToggle(entity.entity_id)}
                    className={`flex items-center justify-between gap-3 rounded-xl border px-4 py-3 text-left transition-colors cursor-pointer disabled:cursor-not-allowed disabled:opacity-50 ${
                      isOn
                        ? "border-sky-500/40 bg-sky-500/10 hover:bg-sky-500/15"
                        : "border-slate-800 bg-slate-950/60 hover:border-slate-700 hover:bg-slate-900/90"
                    }`}
                  >
                    <div className="min-w-0">
                      <p className="truncate text-sm font-medium text-slate-100">
                        {label}
                      </p>
                      <p className="truncate font-mono text-[11px] text-slate-400">
                        {entity.entity_id}
                      </p>
                    </div>
                    <span
                      className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border ${
                        isOn
                          ? "border-sky-400/50 bg-sky-500/20 text-sky-300"
                          : "border-slate-700 bg-slate-800/80 text-slate-400"
                      }`}
                    >
                      <Power className="h-4 w-4" />
                    </span>
                  </button>
                );
              })}
            </div>
          )}
        </Card>
      )}

      <Modal
        open={guideOpen}
        title="Démarrer avec Aether"
        subtitle="3 étapes pour centraliser tous vos appareils"
        onClose={() => setGuideOpen(false)}
        footer={
          <Button variant="primary" onClick={() => setGuideOpen(false)}>
            Compris
          </Button>
        }
      >
        <ol className="list-decimal space-y-2.5 pl-5 text-sm text-slate-300">
          <li>
            Lancez la stack Docker Home Assistant (
            <code className="rounded bg-slate-800 px-1.5 py-0.5 text-xs text-sky-300">
              http://localhost:8123
            </code>
            ) et connectez vos intégrations.
          </li>
          <li>
            Générez un <strong>jeton d&apos;accès longue durée</strong> depuis
            votre profil Home Assistant et renseignez-le dans les Paramètres.
          </li>
          <li>
            Testez la connexion puis cliquez sur{" "}
            <strong>Enregistrer et connecter</strong> : tous vos appareils se
            synchronisent en temps réel.
          </li>
        </ol>
      </Modal>
    </>
  );
}
