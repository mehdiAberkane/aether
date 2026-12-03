import { useState } from "react";
import { Layers, Plus } from "lucide-react";
import { GroupCard } from "../components/groups/GroupCard";
import { GroupEditorModal } from "../components/groups/GroupEditorModal";
import { Button } from "../components/ui/Button";
import { Card } from "../components/ui/Card";
import { Modal } from "../components/ui/Modal";
import { StatusBadge } from "../components/ui/StatusBadge";
import { useAppStore } from "../stores/appStore";
import { useUiStore } from "../stores/uiStore";
import type { DeviceGroup } from "../types/config";

export function GroupsPage() {
  const { searchQuery } = useUiStore();
  const { portableConfig, saveGroup, deleteGroup } = useAppStore();
  const [editorOpen, setEditorOpen] = useState(false);
  const [editingGroup, setEditingGroup] = useState<DeviceGroup | null>(null);
  const [deletingGroup, setDeletingGroup] = useState<DeviceGroup | null>(null);

  const query = searchQuery.trim().toLowerCase();
  const groups = portableConfig.groups.filter((g) =>
    query ? g.name.toLowerCase().includes(query) : true,
  );

  function openCreate() {
    setEditingGroup(null);
    setEditorOpen(true);
  }

  function openEdit(group: DeviceGroup) {
    setEditingGroup(group);
    setEditorOpen(true);
  }

  async function confirmDelete() {
    if (!deletingGroup) return;
    await deleteGroup(deletingGroup.id);
    setDeletingGroup(null);
  }

  return (
    <>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2.5">
          <StatusBadge tone="info">
            {portableConfig.groups.length} groupe(s) configuré(s)
          </StatusBadge>
          <span className="text-xs text-slate-400">
            Les groupes sont aussi accessibles en 1 clic depuis le menu clic
            droit du System Tray.
          </span>
        </div>

        <Button
          variant="primary"
          onClick={openCreate}
          leftIcon={<Plus className="h-4 w-4" />}
        >
          Nouveau groupe
        </Button>
      </div>

      {groups.length === 0 ? (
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
              Créez votre premier groupe (ex. « Bureau », « Salon ») pour
              allumer, éteindre et synchroniser la couleur/luminosité de
              plusieurs marques d&apos;un seul geste.
            </p>
            {!query && (
              <div className="mt-5">
                <Button
                  variant="primary"
                  onClick={openCreate}
                  leftIcon={<Plus className="h-4 w-4" />}
                >
                  Créer mon premier groupe
                </Button>
              </div>
            )}
          </div>
        </Card>
      ) : (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
          {groups.map((group) => (
            <GroupCard
              key={group.id}
              group={group}
              onEdit={openEdit}
              onDelete={(g) => setDeletingGroup(g)}
            />
          ))}
        </div>
      )}

      <GroupEditorModal
        open={editorOpen}
        editingGroup={editingGroup}
        onClose={() => setEditorOpen(false)}
        onSave={saveGroup}
      />

      <Modal
        open={deletingGroup !== null}
        title="Supprimer ce groupe ?"
        subtitle={
          deletingGroup
            ? `Le groupe « ${deletingGroup.name} » sera supprimé (vos appareils Home Assistant ne seront pas affectés).`
            : undefined
        }
        onClose={() => setDeletingGroup(null)}
        footer={
          <>
            <Button variant="ghost" onClick={() => setDeletingGroup(null)}>
              Annuler
            </Button>
            <Button variant="danger" onClick={() => void confirmDelete()}>
              Supprimer
            </Button>
          </>
        }
      >
        <p className="text-sm text-slate-300">
          Confirmez-vous la suppression définitive de ce groupe ?
        </p>
      </Modal>
    </>
  );
}
