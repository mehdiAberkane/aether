import type {
  AutomationCondition,
  SceneAction,
} from "../types/config";
import type { HaEntity } from "../types/ha";
import { getEntityDomain, isEntityActive } from "./haEntities";

export interface AutomationExecutionLog {
  id: string;
  ruleId: string;
  ruleName: string;
  triggerLabel: string;
  status: "success" | "skipped" | "error";
  detail: string;
  timestamp: string;
}

function parseMinutes(hhmm?: string | null): number | null {
  if (!hhmm || !/^\d{2}:\d{2}$/.test(hhmm)) return null;
  const [h, m] = hhmm.split(":").map(Number);
  if (h < 0 || h > 23 || m < 0 || m > 59) return null;
  return h * 60 + m;
}

export function formatCurrentHhMm(now: Date): string {
  const hh = String(now.getHours()).padStart(2, "0");
  const mm = String(now.getMinutes()).padStart(2, "0");
  return `${hh}:${mm}`;
}

export function formatDateMinuteKey(now: Date): string {
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, "0");
  const d = String(now.getDate()).padStart(2, "0");
  return `${y}-${m}-${d} ${formatCurrentHhMm(now)}`;
}

const TRANSIENT_UNAVAILABLE_STATES = new Set(["unavailable", "unknown"]);

/**
 * Détermine si une transition d'état reçue de Home Assistant doit déclencher
 * une règle `entity_state`.
 * - Ignore les chargements initiaux / resynchronisations (`prevState === undefined`).
 * - Ignore les états identiques.
 * - Ignore les transitions depuis ou vers `unavailable` / `unknown` (ex. redémarrage HA).
 */
export function shouldTriggerEntityStateTransition(
  prevState: string | undefined,
  nextState: string | undefined,
  expectedToState?: string | null,
): boolean {
  if (prevState === undefined || nextState === undefined) {
    return false;
  }
  const prevNorm = prevState.trim().toLowerCase();
  const nextNorm = nextState.trim().toLowerCase();
  if (!prevNorm || !nextNorm || prevNorm === nextNorm) {
    return false;
  }
  if (
    TRANSIENT_UNAVAILABLE_STATES.has(prevNorm) ||
    TRANSIENT_UNAVAILABLE_STATES.has(nextNorm)
  ) {
    return false;
  }
  const expected = (expectedToState ?? "").trim().toLowerCase();
  if (expected && nextNorm !== expected) {
    return false;
  }
  return true;
}

/**
 * Évalue toutes les conditions optionnelles (ET logique) d'une règle d'automatisation.
 */
export function evaluateAutomationConditions(
  conditions: AutomationCondition[],
  entities: Record<string, HaEntity>,
  now: Date = new Date(),
): boolean {
  if (conditions.length === 0) {
    return true;
  }

  const nowMinutes = now.getHours() * 60 + now.getMinutes();

  for (const cond of conditions) {
    if (cond.kind === "time_range") {
      const afterMin = parseMinutes(cond.after);
      const beforeMin = parseMinutes(cond.before);
      if (afterMin === null || beforeMin === null) {
        return false;
      }
      if (afterMin <= beforeMin) {
        if (nowMinutes < afterMin || nowMinutes > beforeMin) {
          return false;
        }
      } else {
        // Plage à cheval sur minuit (ex. 22:00 → 07:00)
        if (nowMinutes < afterMin && nowMinutes > beforeMin) {
          return false;
        }
      }
    } else if (cond.kind === "entity_state") {
      const targetId = cond.entityId?.trim();
      if (!targetId) return false;
      const entity = entities[targetId];
      if (!entity) return false;
      const expected = (cond.state ?? "").trim().toLowerCase();
      if (!expected) continue;
      if (expected === "on") {
        if (!isEntityActive(entity)) return false;
      } else if (expected === "off") {
        if (isEntityActive(entity)) return false;
      } else if (entity.state.toLowerCase() !== expected) {
        return false;
      }
    }
  }

  return true;
}

/**
 * Capture l'état instantané d'une liste d'entités Home Assistant en `SceneAction[]`.
 */
export function captureSceneActionsFromEntities(
  entityIds: string[],
  entities: Record<string, HaEntity>,
): SceneAction[] {
  const captured: SceneAction[] = [];

  for (const entityId of entityIds) {
    const ent = entities[entityId];
    if (!ent) continue;

    const active = isEntityActive(ent);
    const domain = getEntityDomain(entityId);
    const action: SceneAction = {
      entityId,
      state: active ? "on" : "off",
    };

    if (active && domain === "light") {
      const attrs = ent.attributes;
      if (typeof attrs.brightness === "number") {
        action.brightness = Math.max(1, Math.min(255, Math.round(attrs.brightness)));
      }
      if (
        Array.isArray(attrs.rgb_color) &&
        attrs.rgb_color.length === 3 &&
        attrs.rgb_color.every((v) => typeof v === "number")
      ) {
        action.rgbColor = [
          Math.max(0, Math.min(255, Math.round(attrs.rgb_color[0]))),
          Math.max(0, Math.min(255, Math.round(attrs.rgb_color[1]))),
          Math.max(0, Math.min(255, Math.round(attrs.rgb_color[2]))),
        ];
      } else if (
        typeof attrs.color_temp_kelvin === "number" &&
        attrs.color_temp_kelvin >= 1000 &&
        attrs.color_temp_kelvin <= 10000
      ) {
        action.colorTempKelvin = Math.round(attrs.color_temp_kelvin);
      }
    }

    captured.push(action);
  }

  return captured;
}
