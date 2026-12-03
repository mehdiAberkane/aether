import { useEffect, useRef, useState } from "react";
import { Lightbulb, Palette, Power, Sun, Thermometer } from "lucide-react";
import { useAppStore } from "../../stores/appStore";
import type { HaEntity } from "../../types/ha";
import {
  COLOR_PRESETS,
  brightnessToPercent,
  getEntityName,
  getLightCapabilities,
  hexToRgb,
  percentToBrightness,
  rgbToHex,
} from "../../utils/haEntities";
import { Button } from "../ui/Button";
import { Modal } from "../ui/Modal";
import { Slider } from "../ui/Slider";

interface LightControlModalProps {
  entity: HaEntity | null;
  onClose: () => void;
}

export function LightControlModal({ entity, onClose }: LightControlModalProps) {
  const { toggleEntity, setLightState } = useAppStore();

  const [brightnessPct, setBrightnessPct] = useState(100);
  const [kelvin, setKelvin] = useState(4000);
  const [hexColor, setHexColor] = useState("#38bdf8");

  const brightnessTimerRef = useRef<number | null>(null);
  const kelvinTimerRef = useRef<number | null>(null);
  const colorTimerRef = useRef<number | null>(null);

  const entityId = entity?.entity_id ?? null;
  const entityBrightness = entity?.attributes.brightness;
  const entityKelvin = entity?.attributes.color_temp_kelvin;
  const entityRgb = entity?.attributes.rgb_color;

  useEffect(() => {
    if (!entityId) return;
    setBrightnessPct(brightnessToPercent(entityBrightness));
    if (typeof entityKelvin === "number") {
      setKelvin(entityKelvin);
    }
    if (Array.isArray(entityRgb) && entityRgb.length === 3) {
      setHexColor(rgbToHex(entityRgb));
    }
  }, [entityId, entityBrightness, entityKelvin, entityRgb]);

  useEffect(() => {
    return () => {
      if (brightnessTimerRef.current !== null) {
        window.clearTimeout(brightnessTimerRef.current);
      }
      if (kelvinTimerRef.current !== null) {
        window.clearTimeout(kelvinTimerRef.current);
      }
      if (colorTimerRef.current !== null) {
        window.clearTimeout(colorTimerRef.current);
      }
    };
  }, []);

  if (!entity) return null;

  const isOn = entity.state === "on";
  const caps = getLightCapabilities(entity);
  const name = getEntityName(entity);

  function scheduleBrightness(nextPct: number) {
    setBrightnessPct(nextPct);
    if (!entity) return;
    if (brightnessTimerRef.current !== null) {
      window.clearTimeout(brightnessTimerRef.current);
    }
    const targetId = entity.entity_id;
    brightnessTimerRef.current = window.setTimeout(() => {
      brightnessTimerRef.current = null;
      void setLightState(targetId, {
        brightness: percentToBrightness(nextPct),
      });
    }, 150);
  }

  function scheduleKelvin(nextKelvin: number) {
    setKelvin(nextKelvin);
    if (!entity) return;
    if (kelvinTimerRef.current !== null) {
      window.clearTimeout(kelvinTimerRef.current);
    }
    const targetId = entity.entity_id;
    kelvinTimerRef.current = window.setTimeout(() => {
      kelvinTimerRef.current = null;
      void setLightState(targetId, { color_temp_kelvin: nextKelvin });
    }, 150);
  }

  function scheduleHexColor(nextHex: string) {
    setHexColor(nextHex);
    if (!entity) return;
    if (colorTimerRef.current !== null) {
      window.clearTimeout(colorTimerRef.current);
    }
    const targetId = entity.entity_id;
    colorTimerRef.current = window.setTimeout(() => {
      colorTimerRef.current = null;
      void setLightState(targetId, { rgb_color: hexToRgb(nextHex) });
    }, 150);
  }

  function applyPreset(rgb: [number, number, number]) {
    if (!entity) return;
    setHexColor(rgbToHex(rgb));
    void setLightState(entity.entity_id, { rgb_color: rgb });
  }

  const clampedKelvin = Math.max(caps.minKelvin, Math.min(caps.maxKelvin, kelvin));

  return (
    <Modal
      open={true}
      title={name}
      subtitle={entity.entity_id}
      onClose={onClose}
      footer={
        <Button variant="secondary" onClick={onClose}>
          Fermer
        </Button>
      }
    >
      <div className="flex flex-col gap-5">
        <div className="flex items-center justify-between rounded-xl border border-slate-800 bg-slate-950/70 px-4 py-3">
          <div className="flex items-center gap-3">
            <div
              className="flex h-10 w-10 items-center justify-center rounded-xl border border-white/10 transition-colors"
              style={{
                backgroundColor: isOn ? `${hexColor}33` : "rgba(30,41,59,0.8)",
                color: isOn ? hexColor : "#94a3b8",
              }}
            >
              <Lightbulb className="h-5 w-5" />
            </div>
            <div>
              <p className="text-sm font-semibold text-slate-100">
                {isOn ? "Ampoule allumée" : "Ampoule éteinte"}
              </p>
              <p className="text-xs text-slate-400">
                {isOn && caps.brightness
                  ? `Luminosité : ${brightnessPct} %`
                  : "Cliquez pour allumer ou éteindre"}
              </p>
            </div>
          </div>

          <Button
            variant={isOn ? "primary" : "secondary"}
            size="sm"
            onClick={() => void toggleEntity(entity)}
            leftIcon={<Power className="h-3.5 w-3.5" />}
          >
            {isOn ? "Éteindre" : "Allumer"}
          </Button>
        </div>

        {caps.brightness && (
          <div className="flex flex-col gap-2">
            <div className="flex items-center gap-1.5 text-xs font-medium text-slate-300">
              <Sun className="h-3.5 w-3.5 text-amber-400" />
              <span>Luminosité</span>
            </div>
            <Slider
              id="modal-light-brightness"
              label="Intensité"
              min={1}
              max={100}
              value={brightnessPct}
              unit=" %"
              onChange={scheduleBrightness}
              onCommit={(pct) => {
                void setLightState(entity.entity_id, {
                  brightness: Math.max(1, Math.min(255, Math.round((pct / 100) * 255))),
                });
              }}
            />
          </div>
        )}

        {caps.colorTemp && (
          <div className="flex flex-col gap-2">
            <div className="flex items-center justify-between text-xs">
              <span className="flex items-center gap-1.5 font-medium text-slate-300">
                <Thermometer className="h-3.5 w-3.5 text-sky-400" />
                <span>Température de couleur</span>
              </span>
              <span className="font-mono text-slate-400">{clampedKelvin} K</span>
            </div>
            <div className="h-1.5 w-full rounded-full bg-gradient-to-r from-amber-400 via-orange-100 to-sky-300 opacity-80" />
            <Slider
              id="modal-light-kelvin"
              min={caps.minKelvin}
              max={caps.maxKelvin}
              step={50}
              value={clampedKelvin}
              unit=" K"
              onChange={scheduleKelvin}
              onCommit={(kelvin) => {
                void setLightState(entity.entity_id, {
                  color_temp_kelvin: kelvin,
                });
              }}
            />
            <div className="flex justify-between text-[11px] text-slate-500">
              <span>Blanc chaud ({caps.minKelvin} K)</span>
              <span>Blanc froid ({caps.maxKelvin} K)</span>
            </div>
          </div>
        )}

        {caps.rgb && (
          <div className="flex flex-col gap-3">
            <div className="flex items-center justify-between">
              <span className="flex items-center gap-1.5 text-xs font-medium text-slate-300">
                <Palette className="h-3.5 w-3.5 text-violet-400" />
                <span>Couleur RGB &amp; presets</span>
              </span>
              <label className="flex items-center gap-2 rounded-lg border border-slate-700 bg-slate-950/80 px-2.5 py-1 text-xs text-slate-300 cursor-pointer">
                <input
                  type="color"
                  value={hexColor}
                  onChange={(e) => scheduleHexColor(e.target.value)}
                  aria-label="Sélecteur de couleur RGB"
                  className="h-4 w-5 cursor-pointer border-0 bg-transparent p-0"
                />
                <span className="font-mono uppercase">{hexColor}</span>
              </label>
            </div>

            <div className="grid grid-cols-5 gap-2">
              {COLOR_PRESETS.map((preset) => {
                const presetHex = rgbToHex(preset.rgb);
                const selected =
                  hexColor.toLowerCase() === presetHex.toLowerCase();
                return (
                  <button
                    key={preset.name}
                    type="button"
                    title={preset.name}
                    onClick={() => applyPreset(preset.rgb)}
                    className={`flex flex-col items-center gap-1 rounded-xl border px-2 py-2 text-[10px] transition-colors cursor-pointer ${
                      selected
                        ? "border-sky-400 bg-slate-800/90 text-slate-100"
                        : "border-slate-800 bg-slate-950/60 text-slate-400 hover:border-slate-700 hover:text-slate-200"
                    }`}
                  >
                    <span
                      className="h-5 w-5 rounded-full border border-white/20 shadow-sm"
                      style={{ backgroundColor: presetHex }}
                    />
                    <span className="w-full truncate text-center">
                      {preset.name}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>
        )}
      </div>
    </Modal>
  );
}
