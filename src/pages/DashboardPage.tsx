import { useMemo, useState } from "react";
import {
  ArrowRight,
  Cpu,
  Eye,
  EyeOff,
  FlaskConical,
  Home,
  Layers,
  LayoutGrid,
  Lightbulb,
  PlugZap,
  SlidersHorizontal,
  Sparkles,
  Star,
  Zap,
} from "lucide-react";
import { getSceneIconComponent } from "../components/automations/SceneEditorModal";
import { EnergyCockpitCard } from "../components/dashboard/EnergyCockpitCard";
import { FocusPomodoroCard } from "../components/dashboard/FocusPomodoroCard";
import { DeviceCard } from "../components/devices/DeviceCard";
import { LightControlModal } from "../components/devices/LightControlModal";
import { GroupCard } from "../components/groups/GroupCard";
import { Button } from "../components/ui/Button";
import { Card } from "../components/ui/Card";
import { Modal } from "../components/ui/Modal";
import { StatusBadge } from "../components/ui/StatusBadge";
import { useAppStore } from "../stores/appStore";
import { useEntitiesMap } from "../stores/entityStore";
import { useUiStore } from "../stores/uiStore";
import type { HaEntity } from "../types/ha";
import {
  ENTITY_CATEGORIES,
  getEntityCategory,
  getEntityName,
  isEntityActive,
  isEntityUnavailable,
  isSystemEntity,
  type EntityCategory,
} from "../utils/haEntities";

export function DashboardPage() {
  const { setActivePage, searchQuery } = useUiStore();
  const entities = useEntitiesMap();
  const {
    portableConfig,
    runScene,
    unhideAllEntities,
    enableMockMode,
    haStatus,
    haVersion,
    areas,
    entityAreaMap,
  } = useAppStore();

  const [guideOpen, setGuideOpen] = useState(false);
  const [category, setCategory] = useState<EntityCategory>("all");
  const [onlyActive, setOnlyActive] = useState(false);
  const [showSystemEntities, setShowSystemEntities] = useState(false);
  const [showHiddenEntities, setShowHiddenEntities] = useState(false);
  const [selectedAreaId, setSelectedAreaId] = useState<string>("all");
  const [groupByArea, setGroupByArea] = useState(false);
  const [activeLightId, setActiveLightId] = useState<string | null>(null);

  const entityList = useMemo(() => Object.values(entities), [entities]);
  const favoriteSet = useMemo(
    () => new Set(portableConfig.favorites),
    [portableConfig.favorites],
  );
  const hiddenSet = useMemo(
    () => new Set(portableConfig.hiddenEntities ?? []),
    [portableConfig.hiddenEntities],
  );
  const vitalSet = useMemo(
    () => new Set(portableConfig.energy?.vitalEntityIds ?? []),
    [portableConfig.energy?.vitalEntityIds],
  );
  const areaList = useMemo(
    () => Object.values(areas).sort((a, b) => a.name.localeCompare(b.name)),
    [areas],
  );

  const systemEntityCount = useMemo(
    () =>
      entityList.filter(
        (e) => !hiddenSet.has(e.entity_id) && isSystemEntity(e.entity_id),
      ).length,
    [entityList, hiddenSet],
  );

  const hiddenEntityCount = useMemo(
    () => entityList.filter((e) => hiddenSet.has(e.entity_id)).length,
    [entityList, hiddenSet],
  );

  const visibleEntities = useMemo(
    () =>
      entityList.filter((e) => {
        const hidden = hiddenSet.has(e.entity_id);
        if (showHiddenEntities) {
          return hidden;
        }
        if (hidden) {
          return false;
        }
        if (!showSystemEntities && isSystemEntity(e.entity_id)) {
          return false;
        }
        return true;
      }),
    [entityList, hiddenSet, showHiddenEntities, showSystemEntities],
  );

  const categoryCounts = useMemo(() => {
    const counts: Record<EntityCategory, number> = {
      all: visibleEntities.length,
      lights: 0,
      switches: 0,
      sensors: 0,
      media: 0,
      climate: 0,
      other: 0,
    };
    for (const entity of visibleEntities) {
      counts[getEntityCategory(entity.entity_id)] += 1;
    }
    return counts;
  }, [visibleEntities]);

  const totalActiveCount = useMemo(
    () =>
      visibleEntities.filter((e) => !isEntityUnavailable(e) && isEntityActive(e))
        .length,
    [visibleEntities],
  );

  const filteredEntities = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();

    return visibleEntities
      .filter((entity) => {
        if (category !== "all" && getEntityCategory(entity.entity_id) !== category) {
          return false;
        }
        if (onlyActive && (isEntityUnavailable(entity) || !isEntityActive(entity))) {
          return false;
        }
        const areaId = entityAreaMap[entity.entity_id];
        if (selectedAreaId === "__none__" && areaId) {
          return false;
        }
        if (
          selectedAreaId !== "all" &&
          selectedAreaId !== "__none__" &&
          areaId !== selectedAreaId
        ) {
          return false;
        }
        if (!q) return true;
        const name = getEntityName(entity).toLowerCase();
        const areaName = areaId ? (areas[areaId]?.name.toLowerCase() ?? "") : "";
        return (
          name.includes(q) ||
          entity.entity_id.toLowerCase().includes(q) ||
          areaName.includes(q)
        );
      })
      .sort((a, b) => {
        const aUnavail = isEntityUnavailable(a);
        const bUnavail = isEntityUnavailable(b);
        if (aUnavail !== bUnavail) return aUnavail ? 1 : -1;

        const aActive = isEntityActive(a);
        const bActive = isEntityActive(b);
        if (aActive !== bActive) return aActive ? -1 : 1;

        return getEntityName(a).localeCompare(getEntityName(b));
      });
  }, [
    visibleEntities,
    category,
    onlyActive,
    selectedAreaId,
    searchQuery,
    entityAreaMap,
    areas,
  ]);

  const favoriteEntities = useMemo(
    () =>
      portableConfig.favorites
        .filter((id) => !hiddenSet.has(id))
        .map((id) => entities[id])
        .filter((e): e is HaEntity => Boolean(e))
        .filter((e) => {
          const q = searchQuery.trim().toLowerCase();
          if (!q) return true;
          return (
            getEntityName(e).toLowerCase().includes(q) ||
            e.entity_id.toLowerCase().includes(q)
          );
        }),
    [portableConfig.favorites, hiddenSet, entities, searchQuery],
  );

  const groupedByArea = useMemo(() => {
    if (!groupByArea) return null;
    const buckets = new Map<string, { label: string; items: HaEntity[] }>();
    for (const entity of filteredEntities) {
      const areaId = entityAreaMap[entity.entity_id];
      const key = areaId ?? "__none__";
      const label = areaId ? (areas[areaId]?.name ?? "Sans pièce") : "Sans pièce";
      const bucket = buckets.get(key);
      if (bucket) {
        bucket.items.push(entity);
      } else {
        buckets.set(key, { label, items: [entity] });
      }
    }
    return Array.from(buckets.entries()).sort(([ka, a], [kb, b]) => {
      if (ka === "__none__") return 1;
      if (kb === "__none__") return -1;
      return a.label.localeCompare(b.label);
    });
  }, [groupByArea, filteredEntities, entityAreaMap, areas]);

  const activeLightEntity = activeLightId ? (entities[activeLightId] ?? null) : null;

  const summaryCards = [
    {
      label: "Entités visibles",
      value: visibleEntities.length,
      icon: Cpu,
      accent: "text-sky-400 bg-sky-500/10 border-sky-500/20",
    },
    {
      label: "Appareils actifs",
      value: totalActiveCount,
      icon: Lightbulb,
      accent: "text-amber-400 bg-amber-500/10 border-amber-500/20",
    },
    {
      label: "Favoris épinglés",
      value: portableConfig.favorites.length,
      icon: Star,
      accent: "text-yellow-300 bg-yellow-500/10 border-yellow-500/20",
    },
    {
      label: "Pièces détectées",
      value: areaList.length,
      icon: Home,
      accent: "text-emerald-400 bg-emerald-500/10 border-emerald-500/20",
    },
  ];

  function renderGrid(items: HaEntity[]) {
    return (
      <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2 xl:grid-cols-3">
        {items.map((entity) => {
          const areaId = entityAreaMap[entity.entity_id];
          const areaName = areaId ? areas[areaId]?.name : undefined;
          return (
            <DeviceCard
              key={entity.entity_id}
              entity={entity}
              areaName={areaName}
              isFavorite={favoriteSet.has(entity.entity_id)}
              isHidden={hiddenSet.has(entity.entity_id)}
              isVital={vitalSet.has(entity.entity_id)}
              onOpenLightControl={(e) => setActiveLightId(e.entity_id)}
            />
          );
        })}
      </div>
    );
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
              tone={
                haStatus === "reconnecting" || haStatus === "syncing"
                  ? "warning"
                  : "danger"
              }
              dot
              pulse={haStatus === "reconnecting" || haStatus === "syncing"}
            >
              {haStatus === "syncing"
                ? "Synchronisation..."
                : haStatus === "reconnecting"
                  ? "Reconnexion..."
                  : "Non connecté"}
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
              <Button
                variant="secondary"
                onClick={enableMockMode}
                leftIcon={<FlaskConical className="h-4 w-4 text-violet-300" />}
              >
                Essayer en mode Bac à sable
              </Button>
              <Button variant="secondary" onClick={() => setGuideOpen(true)}>
                Guide rapide
              </Button>
            </div>
          </div>
        </Card>
      ) : (
        <>
          <EnergyCockpitCard />

          <FocusPomodoroCard />

          {portableConfig.groups.length > 0 && (
            <section className="flex flex-col gap-3">
              <div className="flex items-center justify-between">
                <h2 className="flex items-center gap-2 text-sm font-semibold text-slate-100">
                  <Layers className="h-4 w-4 text-sky-400" />
                  <span>Mes groupes</span>
                </h2>
                <button
                  type="button"
                  onClick={() => setActivePage("groups")}
                  className="text-xs font-medium text-sky-400 hover:text-sky-300 cursor-pointer"
                >
                  Gérer les groupes
                </button>
              </div>
              <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2 xl:grid-cols-3">
                {portableConfig.groups.map((group) => (
                  <GroupCard key={group.id} group={group} compact />
                ))}
              </div>
            </section>
          )}

          {portableConfig.scenes.length > 0 && (
            <section className="flex flex-col gap-3">
              <div className="flex items-center justify-between">
                <h2 className="flex items-center gap-2 text-sm font-semibold text-slate-100">
                  <Sparkles className="h-4 w-4 text-violet-400" />
                  <span>Mes scènes</span>
                </h2>
                <button
                  type="button"
                  onClick={() => setActivePage("automations")}
                  className="text-xs font-medium text-sky-400 hover:text-sky-300 cursor-pointer"
                >
                  Gérer les scènes
                </button>
              </div>
              <div className="flex flex-wrap gap-2.5">
                {portableConfig.scenes.map((scene) => {
                  const Icon = getSceneIconComponent(scene.icon);
                  return (
                    <button
                      key={scene.id}
                      type="button"
                      onClick={() => void runScene(scene.id)}
                      className="flex cursor-pointer items-center gap-2.5 rounded-xl border border-slate-800 bg-slate-900/75 px-3.5 py-2.5 text-left transition hover:border-violet-400/50 hover:bg-violet-500/10"
                    >
                      <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-violet-500/15 text-violet-300">
                        <Icon className="h-3.5 w-3.5" />
                      </span>
                      <span>
                        <span className="block text-xs font-semibold text-slate-100">
                          {scene.name}
                        </span>
                        <span className="block text-[10px] text-slate-400">
                          {scene.actions.length} appareil(s)
                        </span>
                      </span>
                    </button>
                  );
                })}
              </div>
            </section>
          )}

          {favoriteEntities.length > 0 && (
            <section className="flex flex-col gap-3">
              <div className="flex items-center justify-between">
                <h2 className="flex items-center gap-2 text-sm font-semibold text-slate-100">
                  <Star className="h-4 w-4 text-amber-400" fill="currentColor" />
                  <span>Favoris épinglés</span>
                </h2>
                <StatusBadge tone="info">{favoriteEntities.length}</StatusBadge>
              </div>
              {renderGrid(favoriteEntities)}
            </section>
          )}

          <Card className="p-4">
            <div className="flex flex-col gap-3">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex flex-wrap items-center gap-1.5">
                  {ENTITY_CATEGORIES.map((cat) => {
                    const active = category === cat.id;
                    const count = categoryCounts[cat.id];
                    return (
                      <button
                        key={cat.id}
                        type="button"
                        onClick={() => setCategory(cat.id)}
                        className={`inline-flex items-center gap-1.5 rounded-xl px-3 py-1.5 text-xs font-medium transition-colors cursor-pointer ${
                          active
                            ? "bg-sky-500 text-slate-950 font-semibold"
                            : "bg-slate-800/80 text-slate-300 hover:bg-slate-700/80 hover:text-slate-100"
                        }`}
                      >
                        <span>{cat.label}</span>
                        <span
                          className={`rounded-full px-1.5 py-0.2 text-[10px] ${
                            active
                              ? "bg-slate-950/20 text-slate-950"
                              : "bg-slate-950/60 text-slate-400"
                          }`}
                        >
                          {count}
                        </span>
                      </button>
                    );
                  })}
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setOnlyActive((v) => !v)}
                    className={`inline-flex items-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-medium transition-colors cursor-pointer ${
                      onlyActive
                        ? "border-amber-400/50 bg-amber-500/15 text-amber-200"
                        : "border-slate-700/80 bg-slate-900/80 text-slate-300 hover:border-slate-600"
                    }`}
                  >
                    <SlidersHorizontal className="h-3.5 w-3.5" />
                    <span>{onlyActive ? "Allumés uniquement" : "Tous les états"}</span>
                  </button>

                  {!showHiddenEntities && (
                    <button
                      type="button"
                      onClick={() => setShowSystemEntities((v) => !v)}
                      title="Afficher ou masquer les entités internes Home Assistant (sun, zone, person, weather, update...)"
                      className={`inline-flex items-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-medium transition-colors cursor-pointer ${
                        showSystemEntities
                          ? "border-violet-400/50 bg-violet-500/15 text-violet-200"
                          : "border-slate-700/80 bg-slate-900/80 text-slate-300 hover:border-slate-600"
                      }`}
                    >
                      <Cpu className="h-3.5 w-3.5" />
                      <span>Entités système</span>
                      {systemEntityCount > 0 && (
                        <span
                          className={`rounded-full px-1.5 text-[10px] ${
                            showSystemEntities
                              ? "bg-violet-400/20 text-violet-100"
                              : "bg-slate-950/70 text-slate-400"
                          }`}
                        >
                          {systemEntityCount}
                        </span>
                      )}
                    </button>
                  )}

                  {(hiddenEntityCount > 0 || showHiddenEntities) && (
                    <button
                      type="button"
                      onClick={() => setShowHiddenEntities((v) => !v)}
                      title="Voir les appareils masqués manuellement pour les réafficher"
                      className={`inline-flex items-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-medium transition-colors cursor-pointer ${
                        showHiddenEntities
                          ? "border-sky-400/50 bg-sky-500/15 text-sky-200"
                          : "border-slate-700/80 bg-slate-900/80 text-slate-300 hover:border-slate-600"
                      }`}
                    >
                      {showHiddenEntities ? (
                        <Eye className="h-3.5 w-3.5" />
                      ) : (
                        <EyeOff className="h-3.5 w-3.5" />
                      )}
                      <span>Masqués</span>
                      <span
                        className={`rounded-full px-1.5 text-[10px] ${
                          showHiddenEntities
                            ? "bg-sky-400/20 text-sky-100"
                            : "bg-slate-950/70 text-slate-400"
                        }`}
                      >
                        {hiddenEntityCount}
                      </span>
                    </button>
                  )}

                  {areaList.length > 0 && (
                    <>
                      <select
                        value={selectedAreaId}
                        onChange={(e) => setSelectedAreaId(e.target.value)}
                        aria-label="Filtrer par pièce"
                        className="h-8 rounded-xl border border-slate-700/80 bg-slate-900/90 px-2.5 text-xs text-slate-200 outline-none focus:border-sky-500"
                      >
                        <option value="all">Toutes les pièces</option>
                        {areaList.map((area) => (
                          <option key={area.area_id} value={area.area_id}>
                            {area.name}
                          </option>
                        ))}
                        <option value="__none__">Sans pièce</option>
                      </select>

                      <button
                        type="button"
                        onClick={() => setGroupByArea((v) => !v)}
                        className={`inline-flex items-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-medium transition-colors cursor-pointer ${
                          groupByArea
                            ? "border-sky-400/50 bg-sky-500/15 text-sky-200"
                            : "border-slate-700/80 bg-slate-900/80 text-slate-300 hover:border-slate-600"
                        }`}
                      >
                        <LayoutGrid className="h-3.5 w-3.5" />
                        <span>Par pièce</span>
                      </button>
                    </>
                  )}
                </div>
              </div>

              {showHiddenEntities && (
                <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-sky-500/30 bg-sky-500/10 px-3 py-2 text-xs text-sky-100">
                  <span className="flex items-center gap-2">
                    <EyeOff className="h-3.5 w-3.5 text-sky-300" />
                    <span>
                      Affichage des appareils masqués ({hiddenEntityCount}). Cliquez sur
                      l&apos;icône œil d&apos;une carte pour la réafficher.
                    </span>
                  </span>
                  <div className="flex items-center gap-2">
                    {hiddenSet.size > 0 && (
                      <button
                        type="button"
                        onClick={() => {
                          void unhideAllEntities();
                          setShowHiddenEntities(false);
                        }}
                        className="rounded-lg border border-sky-400/40 bg-sky-500/20 px-2.5 py-1 text-xs font-medium text-sky-100 transition-colors hover:bg-sky-500/30 cursor-pointer"
                      >
                        Tout réafficher
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => setShowHiddenEntities(false)}
                      className="text-sky-300 hover:text-sky-200 cursor-pointer"
                    >
                      Retour aux appareils
                    </button>
                  </div>
                </div>
              )}

              <div className="flex items-center justify-between text-xs text-slate-400">
                <span>
                  {filteredEntities.length} appareil(s) affiché(s)
                  {!showHiddenEntities && !showSystemEntities && systemEntityCount > 0
                    ? ` · ${systemEntityCount} entité(s) système filtrée(s)`
                    : ""}
                  {haVersion ? ` · Home Assistant v${haVersion}` : ""}
                </span>
                {(category !== "all" ||
                  onlyActive ||
                  selectedAreaId !== "all" ||
                  showSystemEntities ||
                  showHiddenEntities) && (
                  <button
                    type="button"
                    onClick={() => {
                      setCategory("all");
                      setOnlyActive(false);
                      setSelectedAreaId("all");
                      setShowSystemEntities(false);
                      setShowHiddenEntities(false);
                    }}
                    className="text-sky-400 hover:text-sky-300 cursor-pointer"
                  >
                    Réinitialiser les filtres
                  </button>
                )}
              </div>
            </div>
          </Card>

          {filteredEntities.length === 0 ? (
            <Card>
              <div className="flex flex-col items-center justify-center rounded-xl border border-dashed border-slate-800 bg-slate-950/40 px-6 py-12 text-center">
                <Zap className="h-6 w-6 text-sky-400" />
                <p className="mt-3 text-sm font-medium text-slate-200">
                  Aucun appareil trouvé avec les filtres actuels
                </p>
                <p className="mt-1 text-xs text-slate-400">
                  Essayez d&apos;élargir la recherche ou de basculer sur « Tous
                  les états ».
                </p>
              </div>
            </Card>
          ) : groupedByArea ? (
            <div className="flex flex-col gap-6">
              {groupedByArea.map(([key, group]) => (
                <section key={key} className="flex flex-col gap-3">
                  <div className="flex items-center justify-between">
                    <h2 className="flex items-center gap-2 text-sm font-semibold text-slate-200">
                      <Home className="h-4 w-4 text-sky-400" />
                      <span>{group.label}</span>
                    </h2>
                    <StatusBadge tone="neutral">{group.items.length}</StatusBadge>
                  </div>
                  {renderGrid(group.items)}
                </section>
              ))}
            </div>
          ) : (
            renderGrid(filteredEntities)
          )}
        </>
      )}

      <LightControlModal
        entity={activeLightEntity}
        onClose={() => setActiveLightId(null)}
      />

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
