import { describe, expect, it } from "vitest";
import type { AetherPortableConfig } from "../../types/config";
import { simulateAutomationDryRun } from "../dryRunSimulator";
import { createMockHomeAssistantDataset } from "../mockHomeAssistant";

const SAMPLE_CONFIG: AetherPortableConfig = {
  schemaVersion: 1,
  homeAssistantUrl: "http://localhost:8123",
  favorites: [],
  hiddenEntities: [],
  groups: [
    {
      id: "grp-bureau",
      name: "Bureau",
      entityIds: ["light.govee_ruban_bureau", "switch.meross_prise_ecran"],
    },
  ],
  scenes: [
    {
      id: "scene-soir",
      name: "Soirée",
      actions: [
        {
          entityId: "light.govee_ruban_bureau",
          state: "on",
          brightness: 140,
          rgbColor: [255, 160, 40],
        },
      ],
    },
  ],
  automations: [
    {
      id: "auto-night-lock",
      name: "Extinction nuit au verrouillage",
      enabled: true,
      trigger: { kind: "pc_event", event: "session_locked" },
      conditions: [{ kind: "time_range", after: "22:00", before: "07:00" }],
      actions: [{ kind: "group_set", targetId: "grp-bureau", state: "off" }],
    },
    {
      id: "auto-door-scene",
      name: "Entrée soirée",
      enabled: true,
      trigger: {
        kind: "entity_state",
        entityId: "binary_sensor.switchbot_porte_entree",
        toState: "on",
      },
      conditions: [],
      actions: [
        { kind: "run_scene", targetId: "scene-soir" },
        { kind: "wait", delaySeconds: 5 },
        {
          kind: "entity_set",
          targetId: "light.yeelight_plafonnier_salon",
          state: "on",
          brightness: 200,
        },
      ],
    },
    {
      id: "auto-disabled",
      name: "Règle désactivée",
      enabled: false,
      trigger: { kind: "app_start" },
      conditions: [],
      actions: [],
    },
  ],
  shortcuts: [],
  pcContext: {
    enabled: true,
    idleThresholdMinutes: 5,
    rules: [
      {
        id: "pc-lock",
        name: "Veille verrouillage",
        enabled: true,
        trigger: "session_locked",
        targetType: "entity",
        targetId: "light.govee_ruban_bureau",
        actionState: "off",
        restoreOnEnd: true,
      },
    ],
  },
};

describe("dryRunSimulator", () => {
  it("previews all planned commands when trigger and time_range condition match", () => {
    const { entities } = createMockHomeAssistantDataset();
    const report = simulateAutomationDryRun(
      {
        triggerKind: "pc_event",
        simulatedTime: "23:30",
        pcEvent: "session_locked",
      },
      SAMPLE_CONFIG,
      entities,
    );

    expect(report.triggeredCount).toBe(2);
    expect(report.blockedCount).toBe(0);
    expect(report.totalPlannedCommands).toBe(3);

    const autoResult = report.results.find((r) => r.ruleId === "auto-night-lock");
    expect(autoResult?.status).toBe("triggered");
    expect(autoResult?.commands).toHaveLength(2);
    expect(autoResult?.commands[0].service).toBe("turn_off");
  });

  it("reports blocked_condition when simulated time is outside time_range", () => {
    const { entities } = createMockHomeAssistantDataset();
    const report = simulateAutomationDryRun(
      {
        triggerKind: "pc_event",
        simulatedTime: "14:00",
        pcEvent: "session_locked",
      },
      SAMPLE_CONFIG,
      entities,
    );

    const autoResult = report.results.find((r) => r.ruleId === "auto-night-lock");
    expect(autoResult?.status).toBe("blocked_condition");
    expect(autoResult?.commands).toHaveLength(0);
    expect(report.blockedCount).toBe(1);
  });

  it("expands entity_state, scene, wait, entity_set, app_start disabled and PC unlock restore", () => {
    const { entities } = createMockHomeAssistantDataset();

    const doorReport = simulateAutomationDryRun(
      {
        triggerKind: "entity_state",
        simulatedTime: "20:15",
        entityId: "binary_sensor.switchbot_porte_entree",
        entityNewState: "on",
      },
      SAMPLE_CONFIG,
      entities,
    );
    const doorRes = doorReport.results.find((r) => r.ruleId === "auto-door-scene");
    expect(doorRes?.status).toBe("triggered");
    expect(doorRes?.commands).toHaveLength(3);
    expect(doorRes?.commands[1].service).toBe("wait");

    const startReport = simulateAutomationDryRun(
      { triggerKind: "app_start", simulatedTime: "09:00" },
      SAMPLE_CONFIG,
      entities,
    );
    expect(
      startReport.results.find((r) => r.ruleId === "auto-disabled")?.status,
    ).toBe("disabled");

    const unlockReport = simulateAutomationDryRun(
      {
        triggerKind: "pc_event",
        simulatedTime: "08:00",
        pcEvent: "session_unlocked",
      },
      SAMPLE_CONFIG,
      entities,
    );
    const pcRes = unlockReport.results.find((r) => r.ruleId === "pc-lock");
    expect(pcRes?.status).toBe("triggered");
    expect(pcRes?.commands[0].service).toBe("restore_snapshot");
  });
});
