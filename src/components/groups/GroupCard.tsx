import { useEffect, useMemo, useRef, useState } from "react";
import { Palette, Pencil, Power, Sun, Trash2 } from "lucide-react";
import { useAppStore } from "../../stores/appStore";
import type { DeviceGroup } from "../../types/config";
import {
  COLOR_PRESETS,
  brightnessToPercent,
  getEntityDomain,
  getEntityName,
  hexToRgb,
  isEntityActive,
  isEntityUnavailable,
  percentToBrightness,
  rgbToHex,
} from "../../utils/haEntities";
import { StatusBadge } from "../ui/StatusBadge";
import { GroupIcon } from "./GroupIcon";

interface GroupCardProps {
  group: DeviceGroup;
  compact?: boolean;
  onEdit?: (group: DeviceGroup) => void;
  onDelete?: (group: DeviceGroup) => void;
}

export function GroupCard({
  group,
  compact = false,
  onEdit,
  onDelete,
}: GroupCardProps) {
  const { entities, toggleGroup, setGroupLightState } = useAppStore();

  const memberEntities = useMemo(
    () =>
      group.entityIds.map((id) => ({
        id,
        entity: entities[id] ?? null,
      })),
    [group.entityIds, entities],
  );

  const lightMembers = useMemo(
    () =>
      memberEntities.filter((m) => getEntityDomain(m.id) === "light"),
    [memberEntities],
  );

  const activeCount = useMemo(
    () =>
      memberEntities.filter(
        (m) => m.entity && !isEntityUnavailable(m.entity) && isEntityActive(m.entity),
      ).length,
    [memberEntities],
  );

  const totalCount = group.entityIds.length;
  const anyActive = activeCount > 0;
  const allActive = totalCount > 0 && activeCount === totalCount;
  const hasLights = lightMembers.length > 0;

  const avgBrightness = useMemo(() => {
    const values = lightMembers
      .map((m) => m.entity)
      .filter((e): e is NonNullable<typeof e> => Boolean(e && e.state === "on"))
      .map((e) => brightnessToPercent(e.attributes.brightness));
    if (values.length === 0) return 100;
    return Math.round(values.reduce((acc, v) => acc + v, 0) / values.length);
  }, [lightMembers]);

  const [localBrightness, setLocalBrightness] = useState(avgBrightness);
  const [showColorRow, setShowColorRow] = useState(false);
  const [hexColor, setHexColor] = useState(group.color ?? "#38bdf8");
  const draggingRef = useRef(false);
  const brightnessTimerRef = useRef<number | null>(null);
  const colorTimerRef = useRef<number | null>(null);

  useEffect(() => {
    if (!draggingRef.current) {
      setLocalBrightness(avgBrightness);
    }
  }, [avgBrightness]);

  useEffect(() => {
    return () => {
      if (brightnessTimerRef.current !== null) {
        window.clearTimeout(brightnessTimerRef.current);
      }
      if (colorTimerRef.current !== null) {
        window.clearTimeout(colorTimerRef.current);
      }
    };
  }, []);

  function handleBrightnessChange(nextPct: number) {
    draggingRef.current = true;
    setLocalBrightness(nextPct);
    if (brightnessTimerRef.current !== null) {
      window.clearTimeout(brightnessTimerRef.current);
    }
    brightnessTimerRef.current = window.setTimeout(() => {
      brightnessTimerRef.current = null;
      void setGroupLightState(group.id, {
        brightness: percentToBrightness(nextPct),
      });
    }, 160);
  }

  function handleBrightnessCommit(nextPct: number) {
    draggingRef.current = false;
    if (brightnessTimerRef.current !== null) {
      window.clearTimeout(brightnessTimerRef.current);
      brightnessTimerRef.current = null;
    }
    void setGroupLightState(group.id, {
      brightness: percentToBrightness(nextPct),
    });
  }

  function handleColorPick(nextHex: string) {
    setHexColor(nextHex);
    if (colorTimerRef.current !== null) {
      window.clearTimeout(colorTimerRef.current);
    }
    colorTimerRef.current = window.setTimeout(() => {
      colorTimerRef.current = null;
      void setGroupLightState(group.id, { rgb_color: hexToRgb(nextHex) });
    }, 150);
  }

  const accent = group.color ?? "#38bdf8";
  const statusLabel =
    totalCount === 0
      ? "Vide"
      : allActive
        ? `${activeCount}/${totalCount} allumés`
        : anyActive
          ? `${activeCount}/${totalCount} allumés`
          : `0/${totalCount} éteints`;

  return (
    <article
      className={`flex flex-col justify-between gap-3.5 rounded-2xl border p-4 transition-colors ${
        anyActive
          ? "bg-slate-900/90 shadow-lg shadow-black/25"
          : "border-slate-800/90 bg-slate-900/65 hover:border-slate-700/90"
      }`}
      style={
        anyActive
          ? {
              borderColor: `${accent}55`,
              boxShadow: `0 6px 26px -14px ${accent}77`,
            }
          : undefined
      }
    >
      <div className="flex items-start justify-between gap-3">
        <div className="flex min-w-0 items-center gap-3">
          <div
            className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border"
            style={{
              backgroundColor: anyActive ? `${accent}24` : "rgba(15, 23, 42, 0.8)",
              borderColor: anyActive ? `${accent}66` : "rgba(51, 65, 85, 0.7)",
              color: anyActive ? accent : "#94a3b8",
            }}
          >
            <GroupIcon iconId={group.icon} className="h-5 w-5" />
          </div>

          <div className="min-w-0">
            <h3 className="truncate text-sm font-semibold text-slate-100">
              {group.name}
            </h3>
            <div className="mt-1 flex items-center gap-2">
              <StatusBadge
                tone={allActive ? "success" : anyActive ? "info" : "neutral"}
                dot
              >
                {statusLabel}
              </StatusBadge>
            </div>
          </div>
        </div>

        <div className="flex shrink-0 items-center gap-1">
          {!compact && onEdit && (
            <button
              type="button"
              onClick={() => onEdit(group)}
              title="Modifier le groupe"
              aria-label={`Modifier ${group.name}`}
              className="rounded-lg p-1.5 text-slate-400 transition-colors hover:bg-slate-800 hover:text-slate-100 cursor-pointer"
            >
              <Pencil className="h-3.5 w-3.5" />
            </button>
          )}
          {!compact && onDelete && (
            <button
              type="button"
              onClick={() => onDelete(group)}
              title="Supprimer le groupe"
              aria-label={`Supprimer ${group.name}`}
              className="rounded-lg p-1.5 text-slate-400 transition-colors hover:bg-rose-500/15 hover:text-rose-300 cursor-pointer"
            >
              <Trash2 className="h-3.5 w-3.5" />
            </button>
          )}
          <button
            type="button"
            onClick={() => void toggleGroup(group.id)}
            disabled={totalCount === 0}
            title={anyActive ? "Tout éteindre" : "Tout allumer"}
            aria-label={
              anyActive ? `Éteindre ${group.name}` : `Allumer ${group.name}`
            }
            className="flex h-9 w-9 items-center justify-center rounded-xl border transition-colors cursor-pointer disabled:opacity-40"
            style={
              anyActive
                ? {
                    backgroundColor: accent,
                    borderColor: accent,
                    color: "#090d16",
                  }
                : {
                    backgroundColor: "rgba(30, 41, 59, 0.9)",
                    borderColor: "rgba(51, 65, 85, 0.9)",
                    color: "#cbd5e1",
                  }
            }
          >
            <Power className="h-4 w-4" />
          </button>
        </div>
      </div>

      {hasLights && (
        <div className="flex flex-col gap-2.5 rounded-xl border border-slate-800/80 bg-slate-950/55 px-3 py-2.5">
          <div className="flex items-center justify-between gap-2">
            <span className="flex items-center gap-1.5 text-[11px] font-medium text-slate-300">
              <Sun className="h-3.5 w-3.5 text-amber-400" />
              <span>
                Luminosité ({lightMembers.length} ampoule
                {lightMembers.length > 1 ? "s" : ""})
              </span>
            </span>
            <div className="flex items-center gap-2">
              <span className="font-mono text-[11px] text-slate-400">
                {anyActive ? `${localBrightness} %` : "—"}
              </span>
              <button
                type="button"
                onClick={() => setShowColorRow((v) => !v)}
                className={`inline-flex items-center gap-1 rounded-md border px-2 py-0.5 text-[10px] font-medium transition-colors cursor-pointer ${
                  showColorRow
                    ? "border-sky-400/60 bg-sky-500/20 text-sky-200"
                    : "border-slate-700/80 bg-slate-800/80 text-slate-300 hover:border-slate-600"
                }`}
              >
                <Palette className="h-3 w-3" />
                <span>Couleur</span>
              </button>
            </div>
          </div>

          <input
            type="range"
            min={1}
            max={100}
            value={anyActive ? localBrightness : 1}
            aria-label={`Luminosité du groupe ${group.name}`}
            onChange={(e) => handleBrightnessChange(Number(e.target.value))}
            onMouseUp={(e) =>
              handleBrightnessCommit(Number(e.currentTarget.value))
            }
            onTouchEnd={(e) =>
              handleBrightnessCommit(Number(e.currentTarget.value))
            }
            className="aether-slider w-full"
          />

          {showColorRow && (
            <div className="flex flex-wrap items-center gap-1.5 pt-1">
              <input
                type="color"
                value={hexColor}
                onChange={(e) => handleColorPick(e.target.value)}
                aria-label={`Couleur personnalisée pour ${group.name}`}
                className="h-6 w-7 cursor-pointer rounded border border-slate-700 bg-transparent p-0"
              />
              {COLOR_PRESETS.slice(0, 8).map((preset) => {
                const presetHex = rgbToHex(preset.rgb);
                return (
                  <button
                    key={preset.name}
                    type="button"
                    title={preset.name}
                    onClick={() => {
                      setHexColor(presetHex);
                      void setGroupLightState(group.id, {
                        rgb_color: preset.rgb,
                      });
                    }}
                    className="h-5 w-5 rounded-full border border-white/25 transition-transform hover:scale-110 cursor-pointer"
                    style={{ backgroundColor: presetHex }}
                  />
                );
              })}
            </div>
          )}
        </div>
      )}

      {!compact && (
        <div className="flex flex-wrap gap-1.5">
          {memberEntities.map(({ id, entity }) => {
            const on = entity && !isEntityUnavailable(entity) && isEntityActive(entity);
            return (
              <span
                key={id}
                title={id}
                className="inline-flex max-w-full items-center gap-1.5 rounded-lg border border-slate-800 bg-slate-950/60 px-2 py-0.5 text-[11px] text-slate-300"
              >
                <span
                  className={`h-1.5 w-1.5 shrink-0 rounded-full ${
                    on ? "bg-emerald-400" : "bg-slate-600"
                  }`}
                />
                <span className="truncate">
                  {entity ? getEntityName(entity) : id}
                </span>
              </span>
            );
          })}
        </div>
      )}
    </article>
  );
}
