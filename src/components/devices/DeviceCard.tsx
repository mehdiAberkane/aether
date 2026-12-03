import { memo, useEffect, useRef, useState } from "react";
import {
  Activity,
  Battery,
  DoorOpen,
  Droplets,
  Eye,
  EyeOff,
  Fan,
  Lightbulb,
  Music,
  Palette,
  Pause,
  Play,
  Plug,
  Power,
  ShieldCheck,
  Star,
  Thermometer,
  ToggleLeft,
  Volume2,
  Wind,
  Zap,
} from "lucide-react";
import { useAppStore } from "../../stores/appStore";
import { useEntity } from "../../stores/entityStore";
import type { HaEntity } from "../../types/ha";
import {
  brightnessToPercent,
  formatEntityState,
  getEntityDomain,
  getEntityName,
  getLightCapabilities,
  isEntityActive,
  isEntityToggleable,
  isEntityUnavailable,
  percentToBrightness,
  rgbToHex,
} from "../../utils/haEntities";
import { StatusBadge } from "../ui/StatusBadge";

interface DeviceCardProps {
  entity: HaEntity;
  areaName?: string;
  isFavorite: boolean;
  isHidden?: boolean;
  isVital?: boolean;
  onOpenLightControl: (entity: HaEntity) => void;
}

function EntityIcon({ entity, active }: { entity: HaEntity; active: boolean }) {
  const domain = getEntityDomain(entity.entity_id);
  const dc = entity.attributes.device_class;
  const cls = "h-4 w-4 shrink-0";

  if (domain === "light") return <Lightbulb className={cls} />;
  if (domain === "switch") return <Plug className={cls} />;
  if (domain === "fan") return <Fan className={cls} />;
  if (domain === "media_player") return <Music className={cls} />;
  if (domain === "climate") return <Wind className={cls} />;

  if (domain === "sensor" || domain === "binary_sensor") {
    if (dc === "temperature") return <Thermometer className={cls} />;
    if (dc === "humidity") return <Droplets className={cls} />;
    if (dc === "power" || dc === "energy" || dc === "current" || dc === "voltage") {
      return <Zap className={cls} />;
    }
    if (dc === "battery") return <Battery className={cls} />;
    if (dc === "door" || dc === "window" || dc === "opening") {
      return <DoorOpen className={cls} />;
    }
    return <Activity className={cls} />;
  }

  return active ? <Power className={cls} /> : <ToggleLeft className={cls} />;
}

export const DeviceCard = memo(function DeviceCard({
  entity: initialEntity,
  areaName,
  isFavorite,
  isHidden = false,
  isVital = false,
  onOpenLightControl,
}: DeviceCardProps) {
  const liveEntity = useEntity(initialEntity.entity_id);
  const entity = liveEntity ?? initialEntity;
  const {
    toggleEntity,
    setLightState,
    toggleFavorite,
    hideEntity,
    unhideEntity,
    callService,
  } = useAppStore();

  const domain = getEntityDomain(entity.entity_id);
  const unavailable = isEntityUnavailable(entity);
  const active = !unavailable && isEntityActive(entity);
  const toggleable = isEntityToggleable(entity);
  const isLight = domain === "light";
  const isMedia = domain === "media_player";
  const isSensor = domain === "sensor" || domain === "binary_sensor";
  const lightCaps = isLight ? getLightCapabilities(entity) : null;

  const [localBrightness, setLocalBrightness] = useState<number>(
    brightnessToPercent(entity.attributes.brightness),
  );
  const draggingBrightnessRef = useRef(false);
  const brightnessTimerRef = useRef<number | null>(null);

  const rawVolume =
    typeof entity.attributes.volume_level === "number"
      ? Math.round(entity.attributes.volume_level * 100)
      : null;
  const [localVolume, setLocalVolume] = useState<number>(rawVolume ?? 40);
  const volumeTimerRef = useRef<number | null>(null);

  useEffect(() => {
    if (!draggingBrightnessRef.current) {
      setLocalBrightness(brightnessToPercent(entity.attributes.brightness));
    }
  }, [entity.attributes.brightness]);

  useEffect(() => {
    if (rawVolume !== null) {
      setLocalVolume(rawVolume);
    }
  }, [rawVolume]);

  useEffect(() => {
    return () => {
      if (brightnessTimerRef.current !== null) {
        window.clearTimeout(brightnessTimerRef.current);
      }
      if (volumeTimerRef.current !== null) {
        window.clearTimeout(volumeTimerRef.current);
      }
    };
  }, []);

  function handleBrightnessChange(nextPct: number) {
    draggingBrightnessRef.current = true;
    setLocalBrightness(nextPct);
    if (brightnessTimerRef.current !== null) {
      window.clearTimeout(brightnessTimerRef.current);
    }
    brightnessTimerRef.current = window.setTimeout(() => {
      brightnessTimerRef.current = null;
      void setLightState(entity.entity_id, {
        brightness: percentToBrightness(nextPct),
      });
    }, 160);
  }

  function handleBrightnessCommit(nextPct: number) {
    draggingBrightnessRef.current = false;
    if (brightnessTimerRef.current !== null) {
      window.clearTimeout(brightnessTimerRef.current);
      brightnessTimerRef.current = null;
    }
    void setLightState(entity.entity_id, {
      brightness: percentToBrightness(nextPct),
    });
  }

  function handleVolumeChange(nextVol: number) {
    setLocalVolume(nextVol);
    if (volumeTimerRef.current !== null) {
      window.clearTimeout(volumeTimerRef.current);
    }
    volumeTimerRef.current = window.setTimeout(() => {
      volumeTimerRef.current = null;
      void callService("media_player", "volume_set", {
        entity_id: entity.entity_id,
        volume_level: Number((nextVol / 100).toFixed(2)),
      });
    }, 160);
  }

  const name = getEntityName(entity);
  const stateLabel = formatEntityState(entity);
  const lightRgbHex =
    isLight && active && Array.isArray(entity.attributes.rgb_color)
      ? rgbToHex(entity.attributes.rgb_color)
      : null;

  const mediaTitle =
    typeof entity.attributes.media_title === "string"
      ? entity.attributes.media_title
      : null;

  return (
    <article
      className={`group relative flex flex-col justify-between gap-3 rounded-2xl border p-4 transition-colors ${
        isHidden
          ? "border-dashed border-slate-700/80 bg-slate-950/60 opacity-80"
          : unavailable
            ? "border-slate-800/70 bg-slate-950/45 opacity-65"
            : active
              ? "border-sky-500/35 bg-slate-900/90 shadow-md shadow-sky-950/30"
              : "border-slate-800/90 bg-slate-900/65 hover:border-slate-700/90"
      }`}
      style={
        lightRgbHex
          ? {
              borderColor: `${lightRgbHex}55`,
              boxShadow: `0 6px 24px -12px ${lightRgbHex}66`,
            }
          : undefined
      }
    >
      <div className="flex items-start justify-between gap-2.5">
        <div className="flex min-w-0 items-start gap-3">
          <div
            className={`mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border transition-colors ${
              unavailable
                ? "border-slate-800 bg-slate-900 text-slate-500"
                : active
                  ? "border-sky-400/40 bg-sky-500/15 text-sky-300"
                  : "border-slate-800 bg-slate-950/70 text-slate-400"
            }`}
            style={
              lightRgbHex
                ? {
                    borderColor: `${lightRgbHex}66`,
                    backgroundColor: `${lightRgbHex}22`,
                    color: lightRgbHex,
                  }
                : undefined
            }
          >
            <EntityIcon entity={entity} active={active} />
          </div>

          <div className="min-w-0">
            <h3
              className="truncate text-sm font-semibold text-slate-100"
              title={name}
            >
              {name}
            </h3>
            <div className="mt-0.5 flex flex-wrap items-center gap-1.5">
              {areaName && (
                <span className="rounded-md bg-slate-800/80 px-1.5 py-0.5 text-[10px] font-medium text-slate-300">
                  {areaName}
                </span>
              )}
              {isVital && (
                <span
                  title="Prise vitale protégée contre la coupure accidentelle"
                  className="inline-flex items-center gap-0.5 rounded-md border border-emerald-500/35 bg-emerald-500/15 px-1.5 py-0.5 text-[10px] font-medium text-emerald-300"
                >
                  <ShieldCheck className="h-2.5 w-2.5" />
                  <span>Vitale</span>
                </span>
              )}
              <span
                className="truncate font-mono text-[10px] text-slate-500"
                title={entity.entity_id}
              >
                {entity.entity_id}
              </span>
            </div>
          </div>
        </div>

        <div className="flex shrink-0 items-center gap-1">
          <button
            type="button"
            onClick={() =>
              void (isHidden
                ? unhideEntity(entity.entity_id)
                : hideEntity(entity.entity_id))
            }
            title={
              isHidden ? "Réafficher cet appareil" : "Masquer cet appareil"
            }
            aria-label={
              isHidden
                ? `Réafficher ${name}`
                : `Masquer ${name}`
            }
            className={`rounded-lg p-1.5 transition-colors cursor-pointer ${
              isHidden
                ? "text-sky-400 hover:bg-sky-500/15"
                : "text-slate-600 opacity-0 group-hover:opacity-100 focus:opacity-100 hover:bg-slate-800 hover:text-slate-300"
            }`}
          >
            {isHidden ? (
              <Eye className="h-3.5 w-3.5" />
            ) : (
              <EyeOff className="h-3.5 w-3.5" />
            )}
          </button>

          <button
            type="button"
            onClick={() => void toggleFavorite(entity.entity_id)}
            title={
              isFavorite ? "Retirer des favoris" : "Épingler dans les favoris"
            }
            aria-label={
              isFavorite ? "Retirer des favoris" : "Épingler dans les favoris"
            }
            className={`rounded-lg p-1.5 transition-colors cursor-pointer ${
              isFavorite
                ? "text-amber-400 hover:bg-amber-500/15"
                : "text-slate-600 hover:bg-slate-800 hover:text-slate-300"
            }`}
          >
            <Star
              className="h-3.5 w-3.5"
              fill={isFavorite ? "currentColor" : "none"}
            />
          </button>

          {toggleable && (
            <button
              type="button"
              disabled={unavailable}
              onClick={() => void toggleEntity(entity)}
              title={
                isVital && active
                  ? "Prise vitale protégée contre la coupure accidentelle"
                  : active
                    ? "Éteindre"
                    : "Allumer"
              }
              aria-label={active ? `Éteindre ${name}` : `Allumer ${name}`}
              className={`flex h-8 w-8 items-center justify-center rounded-xl border transition-colors cursor-pointer disabled:cursor-not-allowed disabled:opacity-40 ${
                isVital && active
                  ? "border-emerald-400/50 bg-emerald-500/20 text-emerald-300 hover:bg-emerald-500/30"
                  : active
                    ? "border-sky-400/50 bg-sky-500 text-slate-950 hover:bg-sky-400"
                    : "border-slate-700 bg-slate-800/90 text-slate-300 hover:border-slate-600 hover:bg-slate-700"
              }`}
            >
              {isVital && active ? (
                <ShieldCheck className="h-4 w-4" />
              ) : (
                <Power className="h-4 w-4" />
              )}
            </button>
          )}
        </div>
      </div>

      {/* Corps contextuel par type d'appareil */}
      {unavailable ? (
        <div className="flex items-center justify-between pt-1">
          <StatusBadge tone="danger" dot>
            Indisponible
          </StatusBadge>
        </div>
      ) : isSensor ? (
        <div className="flex items-baseline justify-between gap-2 rounded-xl border border-slate-800/80 bg-slate-950/60 px-3 py-2">
          <span className="truncate text-lg font-bold tracking-tight text-slate-50">
            {stateLabel}
          </span>
          {entity.attributes.device_class && (
            <span className="text-[11px] capitalize text-slate-500">
              {entity.attributes.device_class}
            </span>
          )}
        </div>
      ) : isLight && lightCaps ? (
        <div className="flex flex-col gap-2.5">
          <div className="flex items-center justify-between gap-2 text-xs">
            <span className={active ? "font-medium text-slate-200" : "text-slate-500"}>
              {stateLabel}
            </span>
            {(lightCaps.rgb || lightCaps.colorTemp || lightCaps.brightness) && (
              <button
                type="button"
                onClick={() => onOpenLightControl(entity)}
                className="inline-flex items-center gap-1 rounded-lg border border-slate-700/80 bg-slate-800/80 px-2 py-1 text-[11px] font-medium text-slate-200 transition-colors hover:border-sky-500/60 hover:text-sky-200 cursor-pointer"
              >
                <Palette className="h-3 w-3" />
                <span>Réglages</span>
              </button>
            )}
          </div>

          {lightCaps.brightness && (
            <input
              type="range"
              min={1}
              max={100}
              value={active ? localBrightness : 0}
              aria-label={`Luminosité de ${name}`}
              onChange={(e) => handleBrightnessChange(Number(e.target.value))}
              onMouseUp={(e) =>
                handleBrightnessCommit(Number(e.currentTarget.value))
              }
              onTouchEnd={(e) =>
                handleBrightnessCommit(Number(e.currentTarget.value))
              }
              className="aether-slider w-full"
            />
          )}
        </div>
      ) : isMedia ? (
        <div className="flex flex-col gap-2">
          <div className="flex items-center justify-between gap-2">
            <span className="truncate text-xs text-slate-300">
              {mediaTitle ?? stateLabel}
            </span>
            <button
              type="button"
              onClick={() =>
                void callService("media_player", "media_play_pause", {
                  entity_id: entity.entity_id,
                })
              }
              aria-label="Lecture / Pause"
              className="rounded-lg border border-slate-700 bg-slate-800/80 p-1.5 text-slate-200 hover:border-sky-500/60 hover:text-sky-200 cursor-pointer"
            >
              {entity.state === "playing" ? (
                <Pause className="h-3.5 w-3.5" />
              ) : (
                <Play className="h-3.5 w-3.5" />
              )}
            </button>
          </div>
          {rawVolume !== null && (
            <div className="flex items-center gap-2">
              <Volume2 className="h-3.5 w-3.5 shrink-0 text-slate-400" />
              <input
                type="range"
                min={0}
                max={100}
                value={localVolume}
                aria-label={`Volume de ${name}`}
                onChange={(e) => handleVolumeChange(Number(e.target.value))}
                className="aether-slider w-full"
              />
              <span className="w-8 text-right font-mono text-[11px] text-slate-400">
                {localVolume}%
              </span>
            </div>
          )}
        </div>
      ) : (
        <div className="flex items-center justify-between text-xs">
          <StatusBadge tone={active ? "success" : "neutral"} dot>
            {stateLabel}
          </StatusBadge>
        </div>
      )}
    </article>
  );
});
