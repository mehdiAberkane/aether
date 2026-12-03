import type {
  AetherPortableConfig,
  AutomationAction,
  AutomationRule,
  PcContextRule,
} from "../types/config";
import type { HaEntity } from "../types/ha";
import { evaluateAutomationConditions } from "./automationEngine";
import { getEntityDomain, getEntityName } from "./haEntities";

export type DryRunTriggerKind = "time" | "pc_event" | "entity_state" | "app_start";

export interface DryRunScenario {
  triggerKind: DryRunTriggerKind;
  /** Heure simulée au format HH:MM (utilisée pour le déclencheur horaire ET les conditions time_range). */
  simulatedTime: string;
  pcEvent?: string;
  entityId?: string;
  entityNewState?: string;
}

export interface PlannedHaCommand {
  domain: string;
  service: string;
  targetEntityId: string;
  targetLabel: string;
  params: Record<string, unknown>;
  delaySeconds?: number;
  note?: string;
}

export type DryRunRuleStatus =
  | "triggered"
  | "blocked_condition"
  | "disabled"
  | "not_matched";

export interface DryRunRuleResult {
  ruleId: string;
  ruleName: string;
  source: "automation" | "pc_context";
  status: DryRunRuleStatus;
  reason: string;
  commands: PlannedHaCommand[];
}

export interface DryRunReport {
  scenarioSummary: string;
  triggeredCount: number;
  blockedCount: number;
  totalPlannedCommands: number;
  results: DryRunRuleResult[];
}

function buildSimulatedDate(hhmm: string): Date {
  const base = new Date();
  if (/^\d{2}:\d{2}$/.test(hhmm)) {
    const [h, m] = hhmm.split(":").map(Number);
    if (h >= 0 && h <= 23 && m >= 0 && m <= 59) {
      base.setHours(h, m, 0, 0);
    }
  }
  return base;
}

function resolveEntityLabel(
  entityId: string,
  entities: Record<string, HaEntity>,
): string {
  const ent = entities[entityId];
  return ent ? getEntityName(ent) : entityId;
}

function expandAutomationActions(
  actions: AutomationAction[],
  config: AetherPortableConfig,
  entities: Record<string, HaEntity>,
): PlannedHaCommand[] {
  const planned: PlannedHaCommand[] = [];

  for (const action of actions) {
    if (action.kind === "wait") {
      planned.push({
        domain: "aether",
        service: "wait",
        targetEntityId: "delay",
        targetLabel: `Pause de ${action.delaySeconds ?? 1} s`,
        params: { delay_seconds: action.delaySeconds ?? 1 },
        delaySeconds: action.delaySeconds ?? 1,
      });
      continue;
    }

    if (action.kind === "entity_set" && action.targetId) {
      const domain = getEntityDomain(action.targetId);
      const service = action.state === "off" ? "turn_off" : "turn_on";
      const params: Record<string, unknown> = { entity_id: action.targetId };
      if (service === "turn_on" && domain === "light") {
        if (typeof action.brightness === "number") {
          params.brightness = action.brightness;
        }
        if (Array.isArray(action.rgbColor)) {
          params.rgb_color = action.rgbColor;
        }
      }
      planned.push({
        domain,
        service,
        targetEntityId: action.targetId,
        targetLabel: resolveEntityLabel(action.targetId, entities),
        params,
      });
      continue;
    }

    if (action.kind === "group_set" && action.targetId) {
      const group = config.groups.find((g) => g.id === action.targetId);
      if (!group) continue;
      const service = action.state === "off" ? "turn_off" : "turn_on";
      for (const entityId of group.entityIds) {
        const domain = getEntityDomain(entityId);
        const params: Record<string, unknown> = { entity_id: entityId };
        if (service === "turn_on" && domain === "light") {
          if (typeof action.brightness === "number") {
            params.brightness = action.brightness;
          }
          if (Array.isArray(action.rgbColor)) {
            params.rgb_color = action.rgbColor;
          }
        }
        planned.push({
          domain,
          service,
          targetEntityId: entityId,
          targetLabel: `${resolveEntityLabel(entityId, entities)} (groupe « ${group.name} »)`,
          params,
        });
      }
      continue;
    }

    if (action.kind === "run_scene" && action.targetId) {
      const scene = config.scenes.find((s) => s.id === action.targetId);
      if (!scene) continue;
      for (const sa of scene.actions) {
        const domain = getEntityDomain(sa.entityId);
        const service = sa.state === "off" ? "turn_off" : "turn_on";
        const params: Record<string, unknown> = { entity_id: sa.entityId };
        if (service === "turn_on" && domain === "light") {
          if (typeof sa.brightness === "number") {
            params.brightness = sa.brightness;
          }
          if (Array.isArray(sa.rgbColor)) {
            params.rgb_color = sa.rgbColor;
          } else if (typeof sa.colorTempKelvin === "number") {
            params.color_temp_kelvin = sa.colorTempKelvin;
          }
        }
        planned.push({
          domain,
          service,
          targetEntityId: sa.entityId,
          targetLabel: `${resolveEntityLabel(sa.entityId, entities)} (scène « ${scene.name} »)`,
          params,
        });
      }
    }
  }

  return planned;
}

function matchesAutomationTrigger(
  rule: AutomationRule,
  scenario: DryRunScenario,
): boolean {
  if (rule.trigger.kind !== scenario.triggerKind) {
    return false;
  }

  switch (scenario.triggerKind) {
    case "time":
      return rule.trigger.time === scenario.simulatedTime;
    case "pc_event":
      return rule.trigger.event === scenario.pcEvent;
    case "app_start":
      return true;
    case "entity_state": {
      if (!scenario.entityId || rule.trigger.entityId !== scenario.entityId) {
        return false;
      }
      const expected = (rule.trigger.toState ?? "").trim().toLowerCase();
      if (!expected) return true;
      return (scenario.entityNewState ?? "").trim().toLowerCase() === expected;
    }
  }
}

function mapPcEventToPcRule(
  pcEvent: string,
): { trigger: PcContextRule["trigger"]; phase: "start" | "end" } | null {
  switch (pcEvent) {
    case "session_locked":
      return { trigger: "session_locked", phase: "start" };
    case "session_unlocked":
      return { trigger: "session_locked", phase: "end" };
    case "idle_start":
      return { trigger: "idle", phase: "start" };
    case "idle_end":
      return { trigger: "idle", phase: "end" };
    case "on_air_start":
      return { trigger: "on_air", phase: "start" };
    case "on_air_end":
      return { trigger: "on_air", phase: "end" };
    case "fullscreen_start":
      return { trigger: "fullscreen", phase: "start" };
    case "fullscreen_end":
      return { trigger: "fullscreen", phase: "end" };
    default:
      return null;
  }
}

function expandPcRuleCommands(
  rule: PcContextRule,
  phase: "start" | "end",
  config: AetherPortableConfig,
  entities: Record<string, HaEntity>,
): PlannedHaCommand[] {
  if (phase === "end") {
    if (!rule.restoreOnEnd) return [];
    return [
      {
        domain: "aether",
        service: "restore_snapshot",
        targetEntityId: rule.targetId,
        targetLabel: `Restauration de l'état précédent (${rule.targetType} : ${rule.targetId})`,
        params: { target_type: rule.targetType, target_id: rule.targetId },
      },
    ];
  }

  if (rule.targetType === "scene") {
    const scene = config.scenes.find((s) => s.id === rule.targetId);
    if (!scene) return [];
    return expandAutomationActions(
      [{ kind: "run_scene", targetId: scene.id }],
      config,
      entities,
    );
  }

  const targetIds =
    rule.targetType === "group"
      ? (config.groups.find((g) => g.id === rule.targetId)?.entityIds ?? [])
      : [rule.targetId];

  const service = rule.actionState === "off" ? "turn_off" : "turn_on";
  return targetIds.map((entityId) => {
    const domain = getEntityDomain(entityId);
    const params: Record<string, unknown> = { entity_id: entityId };
    if (service === "turn_on" && domain === "light") {
      if (typeof rule.brightness === "number") {
        params.brightness = rule.brightness;
      }
      if (Array.isArray(rule.rgbColor)) {
        params.rgb_color = rule.rgbColor;
      }
    }
    return {
      domain,
      service,
      targetEntityId: entityId,
      targetLabel: resolveEntityLabel(entityId, entities),
      params,
    };
  });
}

export function simulateAutomationDryRun(
  scenario: DryRunScenario,
  config: AetherPortableConfig,
  entities: Record<string, HaEntity>,
): DryRunReport {
  const simulatedDate = buildSimulatedDate(scenario.simulatedTime);

  // Snapshot virtuel intégrant l'état simulé si le déclencheur est un changement d'entité
  const virtualEntities: Record<string, HaEntity> = { ...entities };
  if (
    scenario.triggerKind === "entity_state" &&
    scenario.entityId &&
    scenario.entityNewState
  ) {
    const existing = virtualEntities[scenario.entityId];
    if (existing) {
      virtualEntities[scenario.entityId] = {
        ...existing,
        state: scenario.entityNewState,
      };
    }
  }

  const results: DryRunRuleResult[] = [];

  for (const rule of config.automations) {
    if (!matchesAutomationTrigger(rule, scenario)) {
      results.push({
        ruleId: rule.id,
        ruleName: rule.name,
        source: "automation",
        status: "not_matched",
        reason: "Déclencheur non correspondant au scénario simulé.",
        commands: [],
      });
      continue;
    }

    if (!rule.enabled) {
      results.push({
        ruleId: rule.id,
        ruleName: rule.name,
        source: "automation",
        status: "disabled",
        reason: "Règle désactivée.",
        commands: [],
      });
      continue;
    }

    const conditionsOk = evaluateAutomationConditions(
      rule.conditions,
      virtualEntities,
      simulatedDate,
    );
    if (!conditionsOk) {
      results.push({
        ruleId: rule.id,
        ruleName: rule.name,
        source: "automation",
        status: "blocked_condition",
        reason: `Condition(s) non satisfaite(s) à ${scenario.simulatedTime}.`,
        commands: [],
      });
      continue;
    }

    const commands = expandAutomationActions(rule.actions, config, virtualEntities);
    results.push({
      ruleId: rule.id,
      ruleName: rule.name,
      source: "automation",
      status: "triggered",
      reason: `Déclenchée — ${commands.length} commande(s) prévue(s).`,
      commands,
    });
  }

  if (scenario.triggerKind === "pc_event" && scenario.pcEvent && config.pcContext) {
    const mapped = mapPcEventToPcRule(scenario.pcEvent);
    if (mapped) {
      for (const rule of config.pcContext.rules) {
        if (rule.trigger !== mapped.trigger) continue;
        if (!config.pcContext.enabled || !rule.enabled) {
          results.push({
            ruleId: rule.id,
            ruleName: rule.name,
            source: "pc_context",
            status: "disabled",
            reason: !config.pcContext.enabled
              ? "Pont PC Contextuel désactivé."
              : "Règle PC désactivée.",
            commands: [],
          });
          continue;
        }
        const commands = expandPcRuleCommands(
          rule,
          mapped.phase,
          config,
          virtualEntities,
        );
        if (commands.length === 0) {
          results.push({
            ruleId: rule.id,
            ruleName: rule.name,
            source: "pc_context",
            status: "not_matched",
            reason: "Aucune restauration configurée à la fin de cet événement.",
            commands: [],
          });
        } else {
          results.push({
            ruleId: rule.id,
            ruleName: rule.name,
            source: "pc_context",
            status: "triggered",
            reason: `Règle PC déclenchée — ${commands.length} commande(s) prévue(s).`,
            commands,
          });
        }
      }
    }
  }

  const triggeredCount = results.filter((r) => r.status === "triggered").length;
  const blockedCount = results.filter((r) => r.status === "blocked_condition").length;
  const totalPlannedCommands = results.reduce(
    (sum, r) => sum + r.commands.length,
    0,
  );

  let scenarioSummary = `Horaire ${scenario.simulatedTime}`;
  if (scenario.triggerKind === "pc_event") {
    scenarioSummary = `Événement PC « ${scenario.pcEvent ?? "—"} » à ${scenario.simulatedTime}`;
  } else if (scenario.triggerKind === "entity_state") {
    scenarioSummary = `${scenario.entityId ?? "—"} → ${scenario.entityNewState ?? "*"} à ${scenario.simulatedTime}`;
  } else if (scenario.triggerKind === "app_start") {
    scenarioSummary = `Démarrage d'Aether à ${scenario.simulatedTime}`;
  }

  return {
    scenarioSummary,
    triggeredCount,
    blockedCount,
    totalPlannedCommands,
    results,
  };
}
