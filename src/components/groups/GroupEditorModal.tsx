import { useEffect, useMemo, useState } from "react";
import { Check, Lightbulb, Plug, Search } from "lucide-react";
import { useAppStore } from "../../stores/appStore";
import { useEntitiesMap } from "../../stores/entityStore";
import type { DeviceGroup } from "../../types/config";
import {
  getEntityCategory,
  getEntityDomain,
  getEntityName,
  isEntityToggleable,
} from "../../utils/haEntities";
import { Button } from "../ui/Button";
import { Modal } from "../ui/Modal";
import {
  GROUP_COLOR_OPTIONS,
  GROUP_ICON_OPTIONS,
  generateGroupId,
} from "./GroupIcon";

interface GroupEditorModalProps {
  open: boolean;
  editingGroup: DeviceGroup | null;
  onClose: () => void;
  onSave: (group: DeviceGroup) => Promise<void>;
}

type PickerFilter = "all" | "lights" | "switches" | "media";

export function GroupEditorModal({
  open,
  editingGroup,
  onClose,
  onSave,
}: GroupEditorModalProps) {
  const { areas, entityAreaMap } = useAppStore();
  const entities = useEntitiesMap();

  const [name, setName] = useState("");
  const [icon, setIcon] = useState("layers");
  const [color, setColor] = useState<string>(GROUP_COLOR_OPTIONS[0]);
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [filterText, setFilterText] = useState("");
  const [filterDomain, setFilterDomain] = useState<PickerFilter>("all");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    if (editingGroup) {
      setName(editingGroup.name);
      setIcon(editingGroup.icon ?? "layers");
      setColor(editingGroup.color ?? GROUP_COLOR_OPTIONS[0]);
      setSelectedIds([...editingGroup.entityIds]);
    } else {
      setName("");
      setIcon("layers");
      setColor(GROUP_COLOR_OPTIONS[0]);
      setSelectedIds([]);
    }
    setFilterText("");
    setFilterDomain("all");
    setError(null);
  }, [open, editingGroup]);

  const availableEntities = useMemo(() => {
    return Object.values(entities)
      .filter((entity) => isEntityToggleable(entity))
      .sort((a, b) => getEntityName(a).localeCompare(getEntityName(b)));
  }, [entities]);

  const filteredEntities = useMemo(() => {
    const q = filterText.trim().toLowerCase();
    return availableEntities.filter((entity) => {
      const cat = getEntityCategory(entity.entity_id);
      if (filterDomain !== "all" && cat !== filterDomain) return false;
      if (!q) return true;
      const areaId = entityAreaMap[entity.entity_id];
      const areaName = areaId ? (areas[areaId]?.name.toLowerCase() ?? "") : "";
      return (
        getEntityName(entity).toLowerCase().includes(q) ||
        entity.entity_id.toLowerCase().includes(q) ||
        areaName.includes(q)
      );
    });
  }, [availableEntities, filterDomain, filterText, entityAreaMap, areas]);

  const selectedSet = useMemo(() => new Set(selectedIds), [selectedIds]);

  function toggleMember(entityId: string) {
    setSelectedIds((prev) =>
      prev.includes(entityId)
        ? prev.filter((id) => id !== entityId)
        : [...prev, entityId],
    );
  }

  async function handleSubmit(event: React.FormEvent) {
    event.preventDefault();
    const trimmedName = name.trim();
    if (!trimmedName) {
      setError("Veuillez saisir un nom pour le groupe.");
      return;
    }
    if (trimmedName.length > 100) {
      setError("Le nom du groupe ne doit pas dépasser 100 caractères.");
      return;
    }
    if (selectedIds.length === 0) {
      setError("Sélectionnez au moins un appareil à inclure dans le groupe.");
      return;
    }

    setSaving(true);
    setError(null);
    try {
      const payload: DeviceGroup = {
        id: editingGroup ? editingGroup.id : generateGroupId(trimmedName),
        name: trimmedName,
        icon,
        color,
        entityIds: selectedIds,
      };
      await onSave(payload);
      onClose();
    } catch (err: unknown) {
      setError(String(err));
    } finally {
      setSaving(false);
    }
  }

  return (
    <Modal
      open={open}
      title={editingGroup ? "Modifier le groupe" : "Nouveau groupe multi-marques"}
      subtitle="Regroupez librement ampoules (Govee, Yeelight, Tuya) et prises (Meross, Smart Life) pour les piloter en un clic."
      onClose={onClose}
      footer={
        <>
          <Button variant="ghost" onClick={onClose} disabled={saving}>
            Annuler
          </Button>
          <Button
            variant="primary"
            type="submit"
            form="group-editor-form"
            disabled={saving}
          >
            {saving
              ? "Enregistrement..."
              : editingGroup
                ? "Enregistrer"
                : "Créer le groupe"}
          </Button>
        </>
      }
    >
      <form
        id="group-editor-form"
        onSubmit={(e) => void handleSubmit(e)}
        className="flex flex-col gap-4"
      >
        <div className="flex flex-col gap-1.5">
          <label
            htmlFor="group-name"
            className="text-xs font-medium text-slate-300"
          >
            Nom du groupe
          </label>
          <input
            id="group-name"
            type="text"
            maxLength={100}
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="Ex. Bureau, Salon, Ambiance Gaming..."
            className="h-9 rounded-lg border border-slate-700/80 bg-slate-950/80 px-3 text-sm text-slate-100 placeholder-slate-500 outline-none focus:border-sky-500"
          />
        </div>

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <div className="flex flex-col gap-1.5">
            <span className="text-xs font-medium text-slate-300">Icône</span>
            <div className="grid grid-cols-5 gap-1.5">
              {GROUP_ICON_OPTIONS.map((opt) => {
                const Icon = opt.icon;
                const active = icon === opt.id;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    title={opt.label}
                    onClick={() => setIcon(opt.id)}
                    className={`flex h-9 items-center justify-center rounded-lg border transition-colors cursor-pointer ${
                      active
                        ? "border-sky-400 bg-sky-500/20 text-sky-200"
                        : "border-slate-800 bg-slate-950/60 text-slate-400 hover:border-slate-700 hover:text-slate-200"
                    }`}
                  >
                    <Icon className="h-4 w-4" />
                  </button>
                );
              })}
            </div>
          </div>

          <div className="flex flex-col gap-1.5">
            <span className="text-xs font-medium text-slate-300">
              Couleur d&apos;accentuation
            </span>
            <div className="grid grid-cols-4 gap-2 pt-1">
              {GROUP_COLOR_OPTIONS.map((hex) => {
                const active = color.toLowerCase() === hex.toLowerCase();
                return (
                  <button
                    key={hex}
                    type="button"
                    onClick={() => setColor(hex)}
                    aria-label={`Couleur ${hex}`}
                    className={`flex h-8 w-full items-center justify-center rounded-lg border transition-transform cursor-pointer ${
                      active
                        ? "scale-105 border-white ring-2 ring-white/30"
                        : "border-white/15 hover:scale-105"
                    }`}
                    style={{ backgroundColor: hex }}
                  >
                    {active && <Check className="h-3.5 w-3.5 text-slate-950" />}
                  </button>
                );
              })}
            </div>
          </div>
        </div>

        <div className="flex flex-col gap-2">
          <div className="flex items-center justify-between text-xs">
            <span className="font-medium text-slate-300">
              Appareils membres ({selectedIds.length} sélectionné(s))
            </span>
            {selectedIds.length > 0 && (
              <button
                type="button"
                onClick={() => setSelectedIds([])}
                className="text-slate-400 hover:text-slate-200 cursor-pointer"
              >
                Tout désélectionner
              </button>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="relative flex-1 min-w-40">
              <Search className="pointer-events-none absolute top-1/2 left-2.5 h-3.5 w-3.5 -translate-y-1/2 text-slate-500" />
              <input
                type="search"
                value={filterText}
                onChange={(e) => setFilterText(e.target.value)}
                placeholder="Filtrer les appareils..."
                className="h-8 w-full rounded-lg border border-slate-800 bg-slate-950/80 pr-2.5 pl-8 text-xs text-slate-100 placeholder-slate-500 outline-none focus:border-sky-500"
              />
            </div>

            <div className="flex items-center gap-1">
              {(
                [
                  { id: "all", label: "Tous" },
                  { id: "lights", label: "Lumières" },
                  { id: "switches", label: "Prises" },
                  { id: "media", label: "Média" },
                ] as const
              ).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setFilterDomain(tab.id)}
                  className={`rounded-lg px-2 py-1 text-[11px] font-medium transition-colors cursor-pointer ${
                    filterDomain === tab.id
                      ? "bg-sky-500 text-slate-950"
                      : "bg-slate-800/80 text-slate-400 hover:text-slate-200"
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>
          </div>

          <div className="max-h-56 overflow-y-auto rounded-xl border border-slate-800 bg-slate-950/60 p-1.5">
            {filteredEntities.length === 0 ? (
              <p className="px-3 py-6 text-center text-xs text-slate-400">
                {availableEntities.length === 0
                  ? "Connectez Home Assistant pour sélectionner vos appareils."
                  : "Aucun appareil ne correspond à ce filtre."}
              </p>
            ) : (
              <div className="flex flex-col gap-1">
                {filteredEntities.map((entity) => {
                  const checked = selectedSet.has(entity.entity_id);
                  const domain = getEntityDomain(entity.entity_id);
                  const areaId = entityAreaMap[entity.entity_id];
                  const areaName = areaId ? areas[areaId]?.name : undefined;

                  return (
                    <button
                      key={entity.entity_id}
                      type="button"
                      onClick={() => toggleMember(entity.entity_id)}
                      className={`flex items-center justify-between gap-2.5 rounded-lg px-2.5 py-2 text-left transition-colors cursor-pointer ${
                        checked
                          ? "bg-sky-500/15 text-slate-100 ring-1 ring-inset ring-sky-400/35"
                          : "text-slate-300 hover:bg-slate-800/70"
                      }`}
                    >
                      <div className="flex min-w-0 items-center gap-2.5">
                        <span
                          className={`flex h-4 w-4 shrink-0 items-center justify-center rounded border ${
                            checked
                              ? "border-sky-400 bg-sky-500 text-slate-950"
                              : "border-slate-600 bg-slate-900"
                          }`}
                        >
                          {checked && <Check className="h-3 w-3" />}
                        </span>
                        {domain === "light" ? (
                          <Lightbulb className="h-3.5 w-3.5 shrink-0 text-amber-400" />
                        ) : (
                          <Plug className="h-3.5 w-3.5 shrink-0 text-sky-400" />
                        )}
                        <div className="min-w-0">
                          <p className="truncate text-xs font-medium">
                            {getEntityName(entity)}
                          </p>
                          <p className="truncate font-mono text-[10px] text-slate-500">
                            {areaName ? `${areaName} · ` : ""}
                            {entity.entity_id}
                          </p>
                        </div>
                      </div>
                      <span className="shrink-0 rounded bg-slate-900/90 px-1.5 py-0.5 font-mono text-[10px] text-slate-400">
                        {domain}
                      </span>
                    </button>
                  );
                })}
              </div>
            )}
          </div>
        </div>

        {error && (
          <p className="rounded-lg border border-rose-500/35 bg-rose-500/10 px-3 py-2 text-xs text-rose-200">
            {error}
          </p>
        )}
      </form>
    </Modal>
  );
}
