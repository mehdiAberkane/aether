import { invoke } from "@tauri-apps/api/core";
import { isTauriRuntime } from "../utils/runtime";

export type AmbilightMode = "screen" | "screen_zones" | "audio_pulse";
export type LanLightProtocol = "govee_lan" | "yeelight_tcp";
export type AmbilightZone = "all" | "left" | "top" | "right";

export interface LanLightTarget {
  id: string;
  name: string;
  protocol: LanLightProtocol;
  ip: string;
  zone: AmbilightZone;
}

export interface AmbilightStartConfig {
  mode: AmbilightMode;
  fps: number;
  smoothingPercent: number;
  maxBrightnessPercent: number;
  saturationBoostPercent: number;
  lanTargets: LanLightTarget[];
}

export interface AmbilightFrame {
  overall: [number, number, number];
  left: [number, number, number];
  top: [number, number, number];
  right: [number, number, number];
  brightnessPercent: number;
  energyLevel: number;
}

export interface AmbilightStatus {
  running: boolean;
  mode: AmbilightMode;
  fps: number;
  lanTargetsCount: number;
  lastFrame: AmbilightFrame | null;
}

export const INITIAL_AMBILIGHT_STATUS: AmbilightStatus = {
  running: false,
  mode: "screen",
  fps: 12,
  lanTargetsCount: 0,
  lastFrame: null,
};

export async function getAmbilightStatus(): Promise<AmbilightStatus> {
  if (!isTauriRuntime()) {
    return INITIAL_AMBILIGHT_STATUS;
  }
  return invoke<AmbilightStatus>("get_ambilight_status");
}

export async function startAmbilight(
  config: AmbilightStartConfig,
): Promise<AmbilightStatus> {
  if (!isTauriRuntime()) {
    return {
      running: true,
      mode: config.mode,
      fps: config.fps,
      lanTargetsCount: config.lanTargets.length,
      lastFrame: {
        overall: [56, 189, 248],
        left: [168, 85, 247],
        top: [56, 189, 248],
        right: [16, 185, 129],
        brightnessPercent: config.maxBrightnessPercent,
        energyLevel: 72,
      },
    };
  }
  return invoke<AmbilightStatus>("start_ambilight", { config });
}

export async function stopAmbilight(): Promise<AmbilightStatus> {
  if (!isTauriRuntime()) {
    return INITIAL_AMBILIGHT_STATUS;
  }
  return invoke<AmbilightStatus>("stop_ambilight");
}
