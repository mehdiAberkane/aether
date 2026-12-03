export type FocusPresetId = "25_5" | "50_10" | "15_3";
export type FocusPhase = "idle" | "focus" | "break";

export interface FocusPreset {
  id: FocusPresetId;
  label: string;
  description: string;
  focusMinutes: number;
  breakMinutes: number;
}

export const FOCUS_PRESETS: FocusPreset[] = [
  {
    id: "25_5",
    label: "Pomodoro 25 / 5",
    description: "25 min de concentration · 5 min de pause",
    focusMinutes: 25,
    breakMinutes: 5,
  },
  {
    id: "50_10",
    label: "Deep Work 50 / 10",
    description: "50 min de travail profond · 10 min de pause",
    focusMinutes: 50,
    breakMinutes: 10,
  },
  {
    id: "15_3",
    label: "Sprint 15 / 3",
    description: "15 min de sprint rapide · 3 min de pause",
    focusMinutes: 15,
    breakMinutes: 3,
  },
];

export interface FocusLightProfile {
  brightness: number;
  colorTempKelvin?: number;
  rgbColor?: [number, number, number];
}

export const FOCUS_AMBIANCE_LIGHT: FocusLightProfile = {
  brightness: 230, // ~90 %
  colorTempKelvin: 4800,
};

export const BREAK_AMBIANCE_LIGHT: FocusLightProfile = {
  brightness: 128, // ~50 %
  colorTempKelvin: 2600,
};

export const INDICATOR_BUSY_LIGHT: FocusLightProfile = {
  brightness: 210,
  rgbColor: [239, 68, 68], // rouge doux "Occupé"
};

export const INDICATOR_BREAK_LIGHT: FocusLightProfile = {
  brightness: 160,
  rgbColor: [16, 185, 129], // émeraude "Pause"
};

/**
 * Étapes de respiration lumineuse douce (pulse ambre / émeraude) pour signaler
 * la fin d'une session Focus sans sonnerie intrusive.
 */
export const BREATHING_SIGNAL_STEPS: Array<{
  rgbColor: [number, number, number];
  brightness: number;
  delayMs: number;
}> = [
  { rgbColor: [245, 158, 11], brightness: 220, delayMs: 0 },
  { rgbColor: [16, 185, 129], brightness: 120, delayMs: 900 },
  { rgbColor: [16, 185, 129], brightness: 230, delayMs: 1800 },
];

export function getFocusPreset(id: FocusPresetId): FocusPreset {
  return FOCUS_PRESETS.find((p) => p.id === id) ?? FOCUS_PRESETS[0];
}

export function formatCountdown(totalSeconds: number): string {
  const safe = Math.max(0, Math.floor(totalSeconds));
  const mins = Math.floor(safe / 60);
  const secs = safe % 60;
  return `${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")}`;
}

export function computePhaseProgressPercent(
  remainingSeconds: number,
  totalPhaseSeconds: number,
): number {
  if (totalPhaseSeconds <= 0) return 0;
  const elapsed = totalPhaseSeconds - Math.max(0, remainingSeconds);
  return Math.max(0, Math.min(100, Math.round((elapsed / totalPhaseSeconds) * 100)));
}

export interface FocusSessionState {
  phase: FocusPhase;
  paused: boolean;
  presetId: FocusPresetId;
  focusMinutes: number;
  breakMinutes: number;
  remainingSeconds: number;
  completedCycles: number;
  targetLightIds: string[];
  indicatorLightId: string | null;
}

export const INITIAL_FOCUS_SESSION: FocusSessionState = {
  phase: "idle",
  paused: false,
  presetId: "25_5",
  focusMinutes: 25,
  breakMinutes: 5,
  remainingSeconds: 25 * 60,
  completedCycles: 0,
  targetLightIds: [],
  indicatorLightId: null,
};

export function advanceFocusPhase(state: FocusSessionState): FocusSessionState {
  if (state.phase === "focus") {
    return {
      ...state,
      phase: "break",
      paused: false,
      remainingSeconds: state.breakMinutes * 60,
      completedCycles: state.completedCycles + 1,
    };
  }
  return {
    ...state,
    phase: "focus",
    paused: false,
    remainingSeconds: state.focusMinutes * 60,
  };
}
