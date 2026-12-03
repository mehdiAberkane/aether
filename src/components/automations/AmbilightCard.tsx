import { useEffect, useMemo, useRef, useState } from "react";
import { listen } from "@tauri-apps/api/event";
import {
  Check,
  Lightbulb,
  Monitor,
  Music,
  Play,
  Plus,
  Sparkles,
  Square,
  Trash2,
  Wifi,
} from "lucide-react";
import {
  INITIAL_AMBILIGHT_STATUS,
  getAmbilightStatus,
  startAmbilight,
  stopAmbilight,
  type AmbilightFrame,
  type AmbilightMode,
  type AmbilightZone,
  type LanLightProtocol,
  type LanLightTarget,
} from "../../services/ambilightService";
import { useAppStore } from "../../stores/appStore";
import { useEntitiesMap } from "../../stores/entityStore";
import { useUiActions } from "../../stores/uiStore";
import {
  getEntityDomain,
  getEntityName,
  percentToBrightness,
  rgbToHex,
} from "../../utils/haEntities";
import { isTauriRuntime } from "../../utils/runtime";
import { Button } from "../ui/Button";
import { Card } from "../ui/Card";
import { Slider } from "../ui/Slider";
import { StatusBadge } from "../ui/StatusBadge";

const FPS_OPTIONS = [5, 10, 15, 20];

const MODE_OPTIONS: Array<{
  id: AmbilightMode;
  label: string;
  description: string;
  icon: typeof Monitor;
}> = [
  {
    id: "screen",
    label: "Écran global",
    description: "Couleur dominante de tout l'écran",
    icon: Monitor,
  },
  {
    id: "screen_zones",
    label: "Zones (G / H / D)",
    description: "Couleurs distinctes gauche, haut et droite",
    icon: Sparkles,
  },
  {
    id: "audio_pulse",
    label: "Ambiance rythmique",
    description: "Modulation lumineuse dynamique fluide",
    icon: Music,
  },
];

export function AmbilightCard() {
  const { setLightState, haStatus } = useAppStore();
  const { pushToast } = useUiActions();
  const entities = useEntitiesMap();

  const [running, setRunning] = useState(INITIAL_AMBILIGHT_STATUS.running);
  const [mode, setMode] = useState<AmbilightMode>("screen");
  const [fps, setFps] = useState(12);
  const [smoothingPercent, setSmoothingPercent] = useState(55);
  const [maxBrightnessPercent, setMaxBrightnessPercent] = useState(90);
  const [saturationBoostPercent, setSaturationBoostPercent] = useState(130);
  const [frame, setFrame] = useState<AmbilightFrame | null>(null);

  const [lanTargets, setLanTargets] = useState<LanLightTarget[]>([]);
  const [newName, setNewName] = useState("");
  const [newProtocol, setNewProtocol] = useState<LanLightProtocol>("govee_lan");
  const [newIp, setNewIp] = useState("192.168.1.");
  const [newZone, setNewZone] = useState<AmbilightZone>("all");
  const [haMirrorIds, setHaMirrorIds] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);

  const lastHaRelayRef = useRef<number>(0);
  const haMirrorIdsRef = useRef<string[]>(haMirrorIds);
  const runningRef = useRef(running);

  useEffect(() => {
    haMirrorIdsRef.current = haMirrorIds;
  }, [haMirrorIds]);

  useEffect(() => {
    runningRef.current = running;
  }, [running]);

  const rgbLights = useMemo(
    () =>
      Object.values(entities)
        .filter((e) => getEntityDomain(e.entity_id) === "light")
        .sort((a, b) => getEntityName(a).localeCompare(getEntityName(b), "fr")),
    [entities],
  );

  useEffect(() => {
    let active = true;
    void getAmbilightStatus()
      .then((status) => {
        if (!active) return;
        setRunning(status.running);
        setMode(status.mode);
        setFps(status.fps);
        if (status.lastFrame) {
          setFrame(status.lastFrame);
        }
      })
      .catch(() => {});

    if (!isTauriRuntime()) {
      return () => {
        active = false;
      };
    }

    let unlisten: (() => void) | null = null;
    void listen<AmbilightFrame>("aether:ambilight-frame", (event) => {
      const nextFrame = event.payload;
      setFrame(nextFrame);

      // Relais optionnel doux (max 2 FPS) vers les lampes Home Assistant sélectionnées
      const mirrorIds = haMirrorIdsRef.current;
      if (runningRef.current && mirrorIds.length > 0) {
        const now = Date.now();
        if (now - lastHaRelayRef.current >= 500) {
          lastHaRelayRef.current = now;
          const brightness = percentToBrightness(nextFrame.brightnessPercent);
          for (const id of mirrorIds) {
            void setLightState(id, {
              rgb_color: nextFrame.overall,
              brightness,
            });
          }
        }
      }
    }).then((fn) => {
      if (active) unlisten = fn;
      else fn();
    });

    return () => {
      active = false;
      unlisten?.();
    };
  }, [setLightState]);

  function handleAddLanTarget() {
    const ip = newIp.trim();
    if (!ip) return;
    const label =
      newName.trim() ||
      (newProtocol === "govee_lan" ? `Govee LAN (${ip})` : `Yeelight (${ip})`);
    setLanTargets((prev) => [
      ...prev,
      {
        id: `lan-${Date.now().toString(36)}`,
        name: label,
        protocol: newProtocol,
        ip,
        zone: newZone,
      },
    ]);
    setNewName("");
  }

  function handleRemoveLanTarget(id: string) {
    setLanTargets((prev) => prev.filter((t) => t.id !== id));
  }

  function toggleHaMirror(entityId: string) {
    setHaMirrorIds((prev) =>
      prev.includes(entityId)
        ? prev.filter((id) => id !== entityId)
        : [...prev, entityId],
    );
  }

  async function handleStart() {
    setBusy(true);
    try {
      const status = await startAmbilight({
        mode,
        fps,
        smoothingPercent,
        maxBrightnessPercent,
        saturationBoostPercent,
        lanTargets,
      });
      setRunning(status.running);
      if (status.lastFrame) {
        setFrame(status.lastFrame);
      }
      pushToast({
        severity: "success",
        title: "Aether Ambilight démarré",
        description: `Capture active à ${fps} FPS (${lanTargets.length} cible(s) LAN directe(s), ${haMirrorIds.length} lampe(s) HA).`,
      });
    } catch (err: unknown) {
      pushToast({
        severity: "error",
        title: "Impossible de démarrer Ambilight",
        description: String(err),
      });
    } finally {
      setBusy(false);
    }
  }

  async function handleStop() {
    setBusy(true);
    try {
      const status = await stopAmbilight();
      setRunning(status.running);
      pushToast({
        severity: "info",
        title: "Aether Ambilight arrêté",
      });
    } finally {
      setBusy(false);
    }
  }

  const leftHex = frame ? rgbToHex(frame.left) : "#38bdf8";
  const topHex = frame ? rgbToHex(frame.top) : "#818cf8";
  const rightHex = frame ? rgbToHex(frame.right) : "#10b981";
  const overallHex = frame ? rgbToHex(frame.overall) : "#38bdf8";

  return (
    <Card
      title="Aether Ambilight / Screen Sync (Temps réel)"
      subtitle="Synchronise vos lampes RGB avec la couleur dominante de votre écran Windows (capture native Rust < 1 % CPU) via Govee LAN UDP (4003), Yeelight TCP (55443) ou Home Assistant."
      action={
        <div className="flex items-center gap-2">
          <StatusBadge tone={running ? "success" : "neutral"} dot pulse={running}>
            {running ? `Actif · ${fps} FPS` : "Arrêté"}
          </StatusBadge>
          {running ? (
            <Button
              variant="danger"
              size="sm"
              disabled={busy}
              onClick={() => void handleStop()}
              leftIcon={<Square className="h-3.5 w-3.5" />}
            >
              Arrêter
            </Button>
          ) : (
            <Button
              variant="primary"
              size="sm"
              disabled={busy}
              onClick={() => void handleStart()}
              leftIcon={<Play className="h-3.5 w-3.5" />}
            >
              Démarrer
            </Button>
          )}
        </div>
      }
    >
      <div className="flex flex-col gap-4">
        {/* Aperçu visuel temps réel des zones écran */}
        <div className="flex flex-col gap-2 rounded-xl border border-slate-800 bg-slate-950/70 p-3.5">
          <div className="flex items-center justify-between text-xs">
            <span className="font-medium text-slate-300">
              Aperçu temps réel des zones (Gauche · Haut · Droite)
            </span>
            <span className="font-mono text-[11px] text-slate-400">
              Global : {overallHex} ·{" "}
              {frame ? `${frame.brightnessPercent} %` : "En attente"}
            </span>
          </div>
          <div
            className="grid h-12 grid-cols-3 gap-2 rounded-xl p-1.5 transition-all duration-150"
            style={{
              background: `linear-gradient(90deg, ${leftHex}44 0%, ${topHex}44 50%, ${rightHex}44 100%)`,
            }}
          >
            <div
              className="flex items-center justify-center rounded-lg border border-white/15 text-[10px] font-semibold text-white shadow-inner"
              style={{ backgroundColor: leftHex }}
            >
              Gauche
            </div>
            <div
              className="flex items-center justify-center rounded-lg border border-white/15 text-[10px] font-semibold text-white shadow-inner"
              style={{ backgroundColor: topHex }}
            >
              Haut
            </div>
            <div
              className="flex items-center justify-center rounded-lg border border-white/15 text-[10px] font-semibold text-white shadow-inner"
              style={{ backgroundColor: rightHex }}
            >
              Droite
            </div>
          </div>
        </div>

        {/* Mode & paramètres de capture */}
        <div className="grid grid-cols-1 gap-3 lg:grid-cols-3">
          {MODE_OPTIONS.map((opt) => {
            const Icon = opt.icon;
            const active = mode === opt.id;
            return (
              <button
                key={opt.id}
                type="button"
                onClick={() => setMode(opt.id)}
                className={`flex items-start gap-2.5 rounded-xl border p-3 text-left transition-colors cursor-pointer ${
                  active
                    ? "border-sky-400/50 bg-sky-500/15 text-sky-100"
                    : "border-slate-800 bg-slate-950/50 text-slate-300 hover:border-slate-700"
                }`}
              >
                <Icon className="mt-0.5 h-4 w-4 shrink-0 text-sky-400" />
                <div>
                  <p className="text-xs font-semibold">{opt.label}</p>
                  <p className="mt-0.5 text-[11px] text-slate-400">
                    {opt.description}
                  </p>
                </div>
              </button>
            );
          })}
        </div>

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <div className="flex flex-col gap-1.5">
            <span className="text-xs font-medium text-slate-300">
              Fréquence (FPS)
            </span>
            <div className="flex gap-1.5">
              {FPS_OPTIONS.map((val) => (
                <button
                  key={val}
                  type="button"
                  onClick={() => setFps(val)}
                  className={`flex-1 rounded-lg py-1.5 font-mono text-xs cursor-pointer ${
                    fps === val
                      ? "bg-sky-500 font-semibold text-slate-950"
                      : "bg-slate-800 text-slate-300 hover:bg-slate-700"
                  }`}
                >
                  {val}
                </button>
              ))}
            </div>
          </div>

          <Slider
            label="Lissage anti-scintillement"
            value={smoothingPercent}
            min={0}
            max={85}
            step={5}
            onChange={setSmoothingPercent}
          />
          <Slider
            label="Luminosité max"
            value={maxBrightnessPercent}
            min={15}
            max={100}
            step={5}
            onChange={setMaxBrightnessPercent}
          />
          <Slider
            label="Boost saturation"
            value={saturationBoostPercent}
            min={100}
            max={180}
            step={10}
            onChange={setSaturationBoostPercent}
          />
        </div>

        {/* Cibles LAN directes (Govee UDP 4003 / Yeelight TCP 55443) */}
        <div className="flex flex-col gap-2.5 rounded-xl border border-slate-800 bg-slate-950/50 p-3.5">
          <p className="flex items-center gap-1.5 text-xs font-semibold text-slate-200">
            <Wifi className="h-3.5 w-3.5 text-emerald-400" />
            <span>
              Cibles LAN directes ultra-faible latence (sans passer par Home
              Assistant)
            </span>
          </p>

          <div className="grid grid-cols-1 gap-2 sm:grid-cols-5">
            <input
              type="text"
              value={newName}
              onChange={(e) => setNewName(e.target.value)}
              placeholder="Nom (ex. Ruban Bureau)"
              className="h-8 rounded-lg border border-slate-700 bg-slate-950 px-2.5 text-xs text-slate-100 outline-none focus:border-sky-500"
            />
            <select
              value={newProtocol}
              onChange={(e) =>
                setNewProtocol(e.target.value as LanLightProtocol)
              }
              className="h-8 rounded-lg border border-slate-700 bg-slate-950 px-2 text-xs text-slate-100 outline-none focus:border-sky-500"
            >
              <option value="govee_lan">Govee LAN (UDP 4003)</option>
              <option value="yeelight_tcp">Yeelight (TCP 55443)</option>
            </select>
            <input
              type="text"
              value={newIp}
              onChange={(e) => setNewIp(e.target.value)}
              placeholder="192.168.1.42"
              className="h-8 rounded-lg border border-slate-700 bg-slate-950 px-2.5 font-mono text-xs text-slate-100 outline-none focus:border-sky-500"
            />
            <select
              value={newZone}
              onChange={(e) => setNewZone(e.target.value as AmbilightZone)}
              className="h-8 rounded-lg border border-slate-700 bg-slate-950 px-2 text-xs text-slate-100 outline-none focus:border-sky-500"
            >
              <option value="all">Zone : Global</option>
              <option value="left">Zone : Gauche</option>
              <option value="top">Zone : Haut</option>
              <option value="right">Zone : Droite</option>
            </select>
            <Button
              type="button"
              variant="secondary"
              size="sm"
              onClick={handleAddLanTarget}
              leftIcon={<Plus className="h-3.5 w-3.5" />}
            >
              Ajouter IP
            </Button>
          </div>

          {lanTargets.length > 0 && (
            <div className="flex flex-wrap gap-2 pt-1">
              {lanTargets.map((target) => (
                <span
                  key={target.id}
                  className="inline-flex items-center gap-2 rounded-lg border border-emerald-500/30 bg-emerald-500/10 px-2.5 py-1 text-xs text-emerald-100"
                >
                  <span>
                    {target.name} ·{" "}
                    <code className="font-mono text-[11px]">{target.ip}</code> (
                    {target.zone})
                  </span>
                  <button
                    type="button"
                    onClick={() => handleRemoveLanTarget(target.id)}
                    aria-label={`Retirer ${target.name}`}
                    className="text-emerald-300 hover:text-rose-300 cursor-pointer"
                  >
                    <Trash2 className="h-3 w-3" />
                  </button>
                </span>
              ))}
            </div>
          )}
        </div>

        {/* Relais doux vers lampes Home Assistant */}
        {haStatus === "connected" && rgbLights.length > 0 && (
          <div className="flex flex-col gap-2">
            <p className="text-xs font-medium text-slate-300">
              Relais doux vers lampes Home Assistant (2 FPS — compatible Bac à
              sable &amp; lampes sans LAN)
            </p>
            <div className="flex flex-wrap gap-1.5">
              {rgbLights.map((light) => {
                const selected = haMirrorIds.includes(light.entity_id);
                return (
                  <button
                    key={light.entity_id}
                    type="button"
                    onClick={() => toggleHaMirror(light.entity_id)}
                    className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1 text-xs transition-colors cursor-pointer ${
                      selected
                        ? "border-sky-400/50 bg-sky-500/15 font-medium text-sky-200"
                        : "border-slate-800 bg-slate-900/60 text-slate-400 hover:border-slate-700 hover:text-slate-200"
                    }`}
                  >
                    {selected ? (
                      <Check className="h-3 w-3 text-sky-400" />
                    ) : (
                      <Lightbulb className="h-3 w-3 text-slate-500" />
                    )}
                    <span>{getEntityName(light)}</span>
                  </button>
                );
              })}
            </div>
          </div>
        )}
      </div>
    </Card>
  );
}
