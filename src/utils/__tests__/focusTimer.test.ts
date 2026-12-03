import { describe, expect, it } from "vitest";
import {
  BREATHING_SIGNAL_STEPS,
  INITIAL_FOCUS_SESSION,
  advanceFocusPhase,
  computePhaseProgressPercent,
  formatCountdown,
  getFocusPreset,
} from "../focusTimer";

describe("focusTimer", () => {
  it("formats countdowns and computes phase progress accurately", () => {
    expect(formatCountdown(25 * 60)).toBe("25:00");
    expect(formatCountdown(65)).toBe("01:05");
    expect(formatCountdown(-5)).toBe("00:00");

    expect(computePhaseProgressPercent(1500, 1500)).toBe(0);
    expect(computePhaseProgressPercent(750, 1500)).toBe(50);
    expect(computePhaseProgressPercent(0, 1500)).toBe(100);
  });

  it("transitions cleanly between focus and break phases and increments cycles", () => {
    const deepWork = getFocusPreset("50_10");
    expect(deepWork.focusMinutes).toBe(50);
    expect(deepWork.breakMinutes).toBe(10);

    const runningFocus = {
      ...INITIAL_FOCUS_SESSION,
      phase: "focus" as const,
      focusMinutes: 50,
      breakMinutes: 10,
      remainingSeconds: 0,
    };

    const onBreak = advanceFocusPhase(runningFocus);
    expect(onBreak.phase).toBe("break");
    expect(onBreak.remainingSeconds).toBe(600);
    expect(onBreak.completedCycles).toBe(1);

    const nextFocus = advanceFocusPhase(onBreak);
    expect(nextFocus.phase).toBe("focus");
    expect(nextFocus.remainingSeconds).toBe(3000);
    expect(BREATHING_SIGNAL_STEPS.length).toBeGreaterThanOrEqual(2);
  });
});
