import { useMemo, useState } from "react";
import {
  AlertTriangle,
  AppWindow,
  Keyboard,
  Layers,
  Lightbulb,
  Pencil,
  Plus,
  Sparkles,
  Trash2,
} from "lucide-react";
import { ShortcutEditorModal } from "../components/shortcuts/ShortcutEditorModal";
import { Button } from "../components/ui/Button";
import { Card } from "../components/ui/Card";
import { Modal } from "../components/ui/Modal";
import { StatusBadge } from "../components/ui/StatusBadge";
import { Switch } from "../components/ui/Switch";
import { toggleCommandPalette } from "../services/paletteService";
import { useAppStore } from "../stores/appStore";
import { useEntitiesMap } from "../stores/entityStore";
import { useUiStore } from "../stores/uiStore";
import type { ShortcutBinding } from "../types/config";
import { getEntityName } from "../utils/haEntities";
import {
  normalizeAcceleratorForCompare,
  splitAcceleratorKeys,
} from "../utils/shortcutKeys";

function getActionMeta(actionType: ShortcutBinding["actionType"]) {
  switch (actionType) {
    case "toggle_entity":
      return { label: "Basculer l'appareil", icon: Lightbulb };
    case "toggle_group":
      return { label: "Basculer le groupe", icon: Layers };
    case "run_scene":
      return { label: "Lancer la scène", icon: Sparkles };
    case "toggle_window":
      return { label: "Afficher / Masquer Aether", icon: AppWindow };
  }
}

export function ShortcutsPage() {
  const { searchQuery, pushToast } = useUiStore();
  const entities = useEntitiesMap();
  const {
    portableConfig,
    shortcutStatus,
    saveShortcut,
    deleteShortcut,
    toggleShortcutEnabled,
  } = useAppStore();

  const [editorOpen, setEditorOpen] = useState(false);
  const [editingShortcut, setEditingShortcut] =
    useState<ShortcutBinding | null>(null);
  const [deletingShortcut, setDeletingShortcut] =
    useState<ShortcutBinding | null>(null);

  const resolveTargetLabel = (shortcut: ShortcutBinding): string => {
    if (shortcut.actionType === "toggle_window") {
      return "Fenêtre principale Aether";
    }
    const targetId = shortcut.targetId ?? "";
    if (!targetId) return "Cible non définie";

    if (shortcut.actionType === "toggle_entity") {
      const entity = entities[targetId];
      return entity ? getEntityName(entity) : targetId;
    }
    if (shortcut.actionType === "toggle_group") {
      const group = portableConfig.groups.find((g) => g.id === targetId);
      return group ? group.name : `Groupe introuvable (${targetId})`;
    }
    if (shortcut.actionType === "run_scene") {
      const scene = portableConfig.scenes.find((s) => s.id === targetId);
      return scene ? scene.name : `Scène introuvable (${targetId})`;
    }
    return targetId;
  };

  const query = searchQuery.trim().toLowerCase();
  const shortcuts = useMemo(() => {
    return portableConfig.shortcuts.filter((sc) => {
      if (!query) return true;
      const meta = getActionMeta(sc.actionType);
      const target =
        sc.actionType === "toggle_entity" && sc.targetId && entities[sc.targetId]
          ? getEntityName(entities[sc.targetId])
          : sc.actionType === "toggle_group"
            ? (portableConfig.groups.find((g) => g.id === sc.targetId)?.name ??
              sc.targetId ??
              "")
            : sc.actionType === "run_scene"
              ? (portableConfig.scenes.find((s) => s.id === sc.targetId)?.name ??
                sc.targetId ??
                "")
              : "Fenêtre principale Aether";

      return (
        sc.accelerator.toLowerCase().includes(query) ||
        meta.label.toLowerCase().includes(query) ||
        target.toLowerCase().includes(query) ||
        (sc.targetId ?? "").toLowerCase().includes(query)
      );
    });
  }, [portableConfig, entities, query]);

  const activeCount = portableConfig.shortcuts.filter((s) => s.enabled).length;
  const conflictCount = Object.keys(shortcutStatus.errors).length;

  const handleOpenCreate = () => {
    setEditingShortcut(null);
    setEditorOpen(true);
  };

  const handleOpenEdit = (shortcut: ShortcutBinding) => {
    setEditingShortcut(shortcut);
    setEditorOpen(true);
  };

  const handleToggleEnabled = (shortcut: ShortcutBinding, nextEnabled: boolean) => {
    if (nextEnabled) {
      const normalized = normalizeAcceleratorForCompare(shortcut.accelerator);
      const conflict = portableConfig.shortcuts.find(
        (other) =>
          other.id !== shortcut.id &&
          other.enabled &&
          normalizeAcceleratorForCompare(other.accelerator) === normalized,
      );
      if (conflict) {
        pushToast({
          severity: "error",
          title: "Combinaison déjà active",
          description: `« ${shortcut.accelerator} » est déjà utilisé par un autre raccourci actif. Désactivez ou modifiez l'autre raccourci d'abord.`,
        });
        return;
      }
    }
    void toggleShortcutEnabled(shortcut.id, nextEnabled);
  };

  const handleConfirmDelete = async () => {
    if (!deletingShortcut) return;
    await deleteShortcut(deletingShortcut.id);
    setDeletingShortcut(null);
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-sky-500/30 bg-sky-500/10 px-4 py-3">
        <div className="flex items-center gap-3 min-w-0">
          <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-sky-500/20 text-sky-300">
            <Sparkles className="h-4 w-4" />
          </div>
          <div className="min-w-0">
            <p className="text-sm font-semibold text-slate-100">
              Palette de commandes globale (façon Raycast / Spotlight)
            </p>
            <p className="text-xs text-slate-300">
              Appuyez sur{" "}
              <kbd className="rounded border border-sky-400/40 bg-slate-900 px-1.5 py-0.5 font-mono text-[11px] text-sky-300">
                Alt+Espace
              </kbd>{" "}
              depuis n&apos;importe quelle application Windows (ex.{" "}
              <code className="text-sky-200">bureau 35</code>,{" "}
              <code className="text-sky-200">bureau chaud</code>,{" "}
              <code className="text-sky-200">temp</code>).
            </p>
          </div>
        </div>
        <Button
          variant="secondary"
          size="sm"
          onClick={() => void toggleCommandPalette()}
        >
          Ouvrir la palette
        </Button>
      </div>

      <Card
        title="Raccourcis clavier globaux"
        subtitle="Pilotez vos lumières, prises, groupes, scènes ou la fenêtre Aether depuis n'importe quelle application Windows."
        action={
          <div className="flex items-center gap-2">
            {conflictCount > 0 && (
              <StatusBadge tone="danger" dot>
                {conflictCount} conflit(s)
              </StatusBadge>
            )}
            <StatusBadge tone="info">
              {activeCount}/{portableConfig.shortcuts.length} actif(s)
            </StatusBadge>
            <Button variant="primary" size="sm" onClick={handleOpenCreate}>
              <Plus className="h-4 w-4" />
              Nouveau raccourci
            </Button>
          </div>
        }
      >
        {shortcuts.length === 0 ? (
          <div className="flex flex-col items-center justify-center rounded-xl border border-dashed border-slate-800 bg-slate-950/40 px-6 py-12 text-center">
            <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-sky-500/10 text-sky-400">
              <Keyboard className="h-6 w-6" />
            </div>
            <h3 className="mt-4 text-sm font-semibold text-slate-100">
              {query
                ? `Aucun raccourci ne correspond à « ${searchQuery} »`
                : "Aucun raccourci clavier enregistré"}
            </h3>
            <p className="mt-1 max-w-md text-xs text-slate-400">
              Associez des combinaisons globales Windows (ex.{" "}
              <kbd className="rounded border border-slate-700 bg-slate-800 px-1.5 py-0.5 font-mono text-[11px] text-slate-200">
                Ctrl+Alt+L
              </kbd>
              ) à vos appareils, groupes ou à la fenêtre Aether. Ils restent actifs même lorsque l'application est réduite.
            </p>
            {!query && (
              <Button
                variant="primary"
                size="sm"
                className="mt-5"
                onClick={handleOpenCreate}
              >
                <Plus className="h-4 w-4" />
                Créer mon premier raccourci
              </Button>
            )}
          </div>
        ) : (
          <ul className="space-y-2.5">
            {shortcuts.map((sc) => {
              const meta = getActionMeta(sc.actionType);
              const ActionIcon = meta.icon;
              const targetLabel = resolveTargetLabel(sc);
              const systemError = sc.enabled
                ? shortcutStatus.errors[sc.id]
                : undefined;

              return (
                <li
                  key={sc.id}
                  className={`rounded-xl border px-4 py-3 transition ${
                    systemError
                      ? "border-rose-500/40 bg-rose-500/5"
                      : sc.enabled
                        ? "border-slate-800 bg-slate-950/60"
                        : "border-slate-800/60 bg-slate-950/30 opacity-75"
                  }`}
                >
                  <div className="flex flex-wrap items-center justify-between gap-4">
                    <div className="flex min-w-0 items-center gap-3.5">
                      <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-slate-800/80 text-sky-400">
                        <ActionIcon className="h-4 w-4" />
                      </div>

                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="flex flex-wrap items-center gap-1">
                            {splitAcceleratorKeys(sc.accelerator).map(
                              (key, idx) => (
                                <span
                                  key={`${key}-${idx}`}
                                  className="flex items-center gap-1"
                                >
                                  {idx > 0 && (
                                    <span className="text-[11px] text-slate-500">
                                      +
                                    </span>
                                  )}
                                  <kbd className="rounded-md border border-slate-700 bg-slate-800 px-2 py-0.5 font-mono text-xs font-semibold text-sky-300">
                                    {key}
                                  </kbd>
                                </span>
                              ),
                            )}
                          </span>

                          {systemError ? (
                            <StatusBadge tone="danger" dot>
                              Conflit système
                            </StatusBadge>
                          ) : (
                            <StatusBadge
                              tone={sc.enabled ? "success" : "neutral"}
                              dot
                            >
                              {sc.enabled ? "Actif" : "Désactivé"}
                            </StatusBadge>
                          )}
                        </div>

                        <p className="mt-1 truncate text-xs text-slate-300">
                          <span className="text-slate-400">{meta.label} :</span>{" "}
                          <span className="font-medium text-slate-100">
                            {targetLabel}
                          </span>
                        </p>
                      </div>
                    </div>

                    <div className="flex items-center gap-2">
                      <Switch
                        checked={sc.enabled}
                        onChange={(checked) => handleToggleEnabled(sc, checked)}
                        aria-label={`Activer ou désactiver ${sc.accelerator}`}
                      />
                      <Button
                        variant="ghost"
                        size="sm"
                        onClick={() => handleOpenEdit(sc)}
                        title="Modifier le raccourci"
                        aria-label={`Modifier ${sc.accelerator}`}
                      >
                        <Pencil className="h-3.5 w-3.5" />
                      </Button>
                      <Button
                        variant="ghost"
                        size="sm"
                        onClick={() => setDeletingShortcut(sc)}
                        title="Supprimer le raccourci"
                        aria-label={`Supprimer ${sc.accelerator}`}
                        className="text-slate-400 hover:text-rose-400"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </Button>
                    </div>
                  </div>

                  {systemError && (
                    <div className="mt-2.5 flex items-start gap-2 rounded-lg border border-rose-500/30 bg-rose-500/10 px-3 py-2 text-xs text-rose-200">
                      <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                      <span>{systemError}</span>
                    </div>
                  )}
                </li>
              );
            })}
          </ul>
        )}
      </Card>

      <ShortcutEditorModal
        open={editorOpen}
        editingShortcut={editingShortcut}
        onClose={() => setEditorOpen(false)}
        onSave={saveShortcut}
      />

      <Modal
        open={Boolean(deletingShortcut)}
        onClose={() => setDeletingShortcut(null)}
        title="Supprimer ce raccourci ?"
        subtitle={
          deletingShortcut
            ? `La combinaison « ${deletingShortcut.accelerator} » sera immédiatement libérée auprès de Windows.`
            : undefined
        }
        footer={
          <>
            <Button variant="ghost" onClick={() => setDeletingShortcut(null)}>
              Annuler
            </Button>
            <Button
              variant="danger"
              onClick={() => void handleConfirmDelete()}
            >
              Supprimer
            </Button>
          </>
        }
      >
        <p className="text-xs text-slate-400">
          Cette action retire uniquement le raccourci clavier et ne modifie aucun appareil ni groupe.
        </p>
      </Modal>
    </div>
  );
}
