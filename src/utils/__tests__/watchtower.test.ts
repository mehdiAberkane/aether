import { describe, expect, it } from "vitest";
import type { AutomationRule, DeviceGroup, Scene } from "../../types/config";
import type { HaEntity } from "../../types/ha";
import {
  appendActivityLog,
  auditHomeAssistantUrl,
  computeWatchtowerScore,
  detectAutomationLoops,
  evaluateLatencyStats,
  filterActivityLogs,
  findLowBatteryEntities,
  findOfflineEntities,
  MAX_ACTIVITY_LOG_ENTRIES,
} from "../watchtower";

function makeEntity(
  entity_id: string,
  state: string,
  attributes: HaEntity["attributes"] = {},
): HaEntity {
  return {
    entity_id,
    state,
    attributes,
    last_changed: "2026-12-04T00:00:00Z",
    last_updated: "2026-12-04T00:00:00Z",
  };
}

describe("watchtower", () => {
  it("detects offline devices while ignoring non-device domains", () => {
    const entities: Record<string, HaEntity> = {
      "light.bureau": makeEntity("light.bureau", "unavailable", {
        friendly_name: "Lampe Bureau",
      }),
      "sensor.temp": makeEntity("sensor.temp", "unknown", {
        friendly_name: "Température Salon",
      }),
      "switch.prise": makeEntity("switch.prise", "on", {
        friendly_name: "Prise PC",
      }),
      "automation.ignore_me": makeEntity("automation.ignore_me", "unavailable"),
    };

    const offline = findOfflineEntities(entities);
    expect(offline).toHaveLength(2);
    expect(offline.map((e) => e.entityId)).toEqual([
      "light.bureau",
      "sensor.temp",
    ]);
  });

  it("detects low battery sensors and battery attributes with severities", () => {
    const entities: Record<string, HaEntity> = {
      "sensor.switchbot_battery": makeEntity("sensor.switchbot_battery", "12", {
        friendly_name: "SwitchBot Batterie",
        device_class: "battery",
        unit_of_measurement: "%",
      }),
      "sensor.zigbee_door_battery": makeEntity(
        "sensor.zigbee_door_battery",
        "22",
        {
          friendly_name: "Capteur Porte Batterie",
          unit_of_measurement: "%",
        },
      ),
      "sensor.full_battery": makeEntity("sensor.full_battery", "85", {
        device_class: "battery",
        unit_of_measurement: "%",
      }),
      "lock.entree": makeEntity("lock.entree", "locked", {
        friendly_name: "Serrure Entrée",
        battery_level: 14,
      }),
    };

    const low = findLowBatteryEntities(entities);
    expect(low).toHaveLength(3);
    expect(low[0]).toMatchObject({
      entityId: "sensor.switchbot_battery",
      levelPercent: 12,
      severity: "critical",
    });
    expect(low[1]).toMatchObject({
      entityId: "lock.entree",
      levelPercent: 14,
      severity: "critical",
    });
    expect(low[2]).toMatchObject({
      entityId: "sensor.zigbee_door_battery",
      levelPercent: 22,
      severity: "warning",
    });
  });

  it("audits Home Assistant URL encryption across loopback, LAN and public hosts", () => {
    expect(auditHomeAssistantUrl("").severity).toBe("unconfigured");
    expect(auditHomeAssistantUrl("not-a-url").severity).toBe("critical");
    expect(auditHomeAssistantUrl("https://ha.example.com").severity).toBe("ok");
    expect(auditHomeAssistantUrl("http://localhost:8123").severity).toBe("ok");
    expect(auditHomeAssistantUrl("http://127.0.0.1:8123").severity).toBe("ok");
    expect(auditHomeAssistantUrl("http://192.168.1.50:8123").severity).toBe(
      "warning",
    );
    expect(auditHomeAssistantUrl("http://homeassistant.local:8123").severity).toBe(
      "warning",
    );
    expect(auditHomeAssistantUrl("http://203.0.113.10:8123").severity).toBe(
      "critical",
    );
  });

  it("detects both direct self-loops and multi-rule automation cycles", () => {
    const groups: DeviceGroup[] = [
      { id: "grp-1", name: "Salon", entityIds: ["light.salon"] },
    ];
    const scenes: Scene[] = [
      {
        id: "sc-1",
        name: "Nuit",
        actions: [{ entityId: "light.bureau", state: "off" }],
      },
    ];
    const automations: AutomationRule[] = [
      {
        id: "r-self",
        name: "Auto-boucle",
        enabled: true,
        trigger: { kind: "entity_state", entityId: "switch.loop", toState: "on" },
        conditions: [],
        actions: [{ kind: "entity_set", targetId: "switch.loop", state: "off" }],
      },
      {
        id: "r-1",
        name: "Bureau vers Salon",
        enabled: true,
        trigger: { kind: "entity_state", entityId: "light.bureau", toState: "on" },
        conditions: [],
        actions: [{ kind: "group_set", targetId: "grp-1", state: "on" }],
      },
      {
        id: "r-2",
        name: "Salon vers Bureau",
        enabled: true,
        trigger: { kind: "entity_state", entityId: "light.salon", toState: "on" },
        conditions: [],
        actions: [{ kind: "run_scene", targetId: "sc-1" }],
      },
      {
        id: "r-disabled",
        name: "Désactivée",
        enabled: false,
        trigger: { kind: "entity_state", entityId: "light.x" },
        conditions: [],
        actions: [{ kind: "entity_set", targetId: "light.x", state: "on" }],
      },
    ];

    const loops = detectAutomationLoops(automations, groups, scenes);
    expect(loops.some((l) => l.kind === "self_loop" && l.ruleIds.includes("r-self"))).toBe(
      true,
    );
    expect(
      loops.some(
        (l) =>
          l.kind === "cycle" &&
          l.ruleIds.includes("r-1") &&
          l.ruleIds.includes("r-2"),
      ),
    ).toBe(true);
    expect(loops.some((l) => l.ruleIds.includes("r-disabled"))).toBe(false);
  });

  it("evaluates WebSocket latency stats and Watchtower score", () => {
    expect(evaluateLatencyStats([]).status).toBe("unknown");
    expect(evaluateLatencyStats([12, 18, 15])).toEqual({
      currentMs: 15,
      averageMs: 15,
      minMs: 12,
      maxMs: 18,
      status: "excellent",
    });
    expect(evaluateLatencyStats([80]).status).toBe("good");
    expect(evaluateLatencyStats([180]).status).toBe("degraded");

    const healthy = computeWatchtowerScore({
      offlineCount: 0,
      criticalBatteryCount: 0,
      warningBatteryCount: 0,
      urlSeverity: "ok",
      mqttAnonymousAllowed: false,
      automationLoopCount: 0,
    });
    expect(healthy).toEqual({
      score: 100,
      grade: "healthy",
      criticalCount: 0,
      warningCount: 0,
    });

    const critical = computeWatchtowerScore({
      offlineCount: 2,
      criticalBatteryCount: 1,
      warningBatteryCount: 1,
      urlSeverity: "critical",
      mqttAnonymousAllowed: true,
      automationLoopCount: 1,
    });
    expect(critical.grade).toBe("critical");
    expect(critical.score).toBeLessThan(60);
    expect(critical.criticalCount).toBe(3);
  });

  it("appends, caps, and filters local activity logs", () => {
    let logs = appendActivityLog([], {
      source: "ui",
      action: "light.turn_on",
      target: "Lampe Bureau",
    });
    logs = appendActivityLog(logs, {
      source: "shortcut",
      action: "run_scene",
      target: "Soirée",
      status: "blocked",
      details: "Prise vitale",
    });

    expect(logs).toHaveLength(2);
    expect(filterActivityLogs(logs, { source: "shortcut" })).toHaveLength(1);
    expect(filterActivityLogs(logs, { status: "blocked" })).toHaveLength(1);
    expect(filterActivityLogs(logs, { query: "bureau" })).toHaveLength(1);

    let many = logs;
    for (let i = 0; i < MAX_ACTIVITY_LOG_ENTRIES + 15; i += 1) {
      many = appendActivityLog(many, {
        source: "automation",
        action: "tick",
        target: `entity.${i}`,
      });
    }
    expect(many).toHaveLength(MAX_ACTIVITY_LOG_ENTRIES);
  });
});
