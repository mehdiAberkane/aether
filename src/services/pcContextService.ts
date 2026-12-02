import { invoke } from "@tauri-apps/api/core";
import type { PcContextConfig } from "../types/config";

export interface PcContextSnapshot {
  supported: boolean;
  sessionLocked: boolean;
  idleSeconds: number;
  isIdle: boolean;
  micInUse: boolean;
  cameraInUse: boolean;
  onAir: boolean;
  onAirApps: string[];
  isFullscreen: boolean;
  foregroundProcess: string | null;
  idleThresholdMinutes: number;
}

export interface PcContextEventPayload {
  event:
    | "session_locked"
    | "session_unlocked"
    | "idle_start"
    | "idle_end"
    | "on_air_start"
    | "on_air_end"
    | "fullscreen_start"
    | "fullscreen_end"
    | "app_changed";
  previousProcess: string | null;
  snapshot: PcContextSnapshot;
}

export interface PcContextActivityEntry {
  id: string;
  timestamp: string;
  ruleName: string;
  summary: string;
}

export const DEFAULT_PC_CONTEXT_CONFIG: PcContextConfig = {
  enabled: true,
  idleThresholdMinutes: 5,
  rules: [],
};

export const INITIAL_PC_CONTEXT_SNAPSHOT: PcContextSnapshot = {
  supported: false,
  sessionLocked: false,
  idleSeconds: 0,
  isIdle: false,
  micInUse: false,
  cameraInUse: false,
  onAir: false,
  onAirApps: [],
  isFullscreen: false,
  foregroundProcess: null,
  idleThresholdMinutes: 5,
};

export async function getPcContextSnapshot(): Promise<PcContextSnapshot> {
  return invoke<PcContextSnapshot>("get_pc_context_snapshot");
}

export async function setPcContextIdleThreshold(
  minutes: number,
): Promise<number> {
  return invoke<number>("set_pc_context_idle_threshold", { minutes });
}
