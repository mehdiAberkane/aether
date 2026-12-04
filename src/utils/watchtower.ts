import type {
  AutomationRule,
  DeviceGroup,
  Scene,
} from "../types/config";
import type { HaEntity } from "../types/ha";
import { getEntityDomain, getEntityName } from "./haEntities";

export type WatchtowerSeverity = "ok" | "warning" | "critical";

export interface OfflineEntityFinding {
  entityId: string;
  name: string;
  domain: string;
  state: "unavailable" | "unknown";
  lastUpdated: string;
}

export interface LowBatteryFinding {
  entityId: string;
  name: string;
  levelPercent: number;
  severity: "warning" | "critical";
}

export interface UrlSecurityAudit {
  url: string;
  severity: WatchtowerSeverity | "unconfigured";
  title: string;
  details: string;
  recommendation?: string;
}

export interface AutomationLoopFinding {
  id: string;
  kind: "self_loop" | "cycle";
  ruleIds: string[];
  ruleNames: string[];
  entityIds: string[];
  summary: string;
}

export interface LatencyStats {
  currentMs: number | null;
  averageMs: number | null;
  minMs: number | null;
  maxMs: number | null;
  status: "excellent" | "good" | "degraded" | "unknown";
}

export interface WatchtowerScoreResult {
  score: number;
  grade: "healthy" | "attention" | "critical";
  criticalCount: number;
  warningCount: number;
}

export type ActivityLogSource =
  | "ui"
  | "shortcut"
  | "palette"
  | "tray"
  | "pc_context"
  | "automation"
  | "circadian"
  | "focus"
  | "energy"
  | "system";

export type ActivityLogStatus = "success" | "blocked" | "error";

export interface ActivityLogEntry {
  id: string;
  timestamp: string;
  source: ActivityLogSource;
  action: string;
  target: string;
  details?: string;
  status: ActivityLogStatus;
}

export interface ActivityLogInput {
  source: ActivityLogSource;
  action: string;
  target: string;
  details?: string;
  status?: ActivityLogStatus;
}

export interface ActivityLogFilter {
  source?: ActivityLogSource | "all";
  status?: ActivityLogStatus | "all";
  query?: string;
}

export const MAX_ACTIVITY_LOG_ENTRIES = 200;
export const ACTIVITY_LOG_STORAGE_KEY = "aether:watchtower:activity_log:v1";

export const ACTIVITY_LOG_SOURCE_LABELS: Record<ActivityLogSource, string> = {
  ui: "Clic UI",
  shortcut: "Raccourci global",
  palette: "Palette",
  tray: "Barre système",
  pc_context: "Événement PC",
  automation: "Automatisation",
  circadian: "Circadien",
  focus: "Mode Focus",
  energy: "Cockpit Énergie",
  system: "Système",
};

const MONITORED_HEALTH_DOMAINS = new Set([
  "light",
  "switch",
  "sensor",
  "binary_sensor",
  "climate",
  "cover",
  "fan",
  "media_player",
  "lock",
  "vacuum",
  "camera",
]);

/**
 * Recense les appareils du parc en état `unavailable` ou `unknown`.
 */
export function findOfflineEntities(
  entities: Record<string, HaEntity>,
): OfflineEntityFinding[] {
  const findings: OfflineEntityFinding[] = [];
  for (const entity of Object.values(entities)) {
    const domain = getEntityDomain(entity.entity_id);
    if (!MONITORED_HEALTH_DOMAINS.has(domain)) continue;
    const state = entity.state?.trim().toLowerCase();
    if (state === "unavailable" || state === "unknown") {
      findings.push({
        entityId: entity.entity_id,
        name: getEntityName(entity),
        domain,
        state,
        lastUpdated: entity.last_updated,
      });
    }
  }
  return findings.sort((a, b) => a.name.localeCompare(b.name, "fr"));
}

/**
 * Détecte les capteurs ou appareils signalant un niveau de batterie faible.
 */
export function findLowBatteryEntities(
  entities: Record<string, HaEntity>,
  warningThreshold = 25,
  criticalThreshold = 15,
): LowBatteryFinding[] {
  const findings: LowBatteryFinding[] = [];
  const seen = new Set<string>();

  for (const entity of Object.values(entities)) {
    const domain = getEntityDomain(entity.entity_id);
    const attrs = entity.attributes;
    const deviceClass =
      typeof attrs.device_class === "string"
        ? attrs.device_class.toLowerCase()
        : "";
    const unit =
      typeof attrs.unit_of_measurement === "string"
        ? attrs.unit_of_measurement.trim()
        : "";
    const name = getEntityName(entity);

    let level: number | null = null;

    if (
      domain === "sensor" &&
      (deviceClass === "battery" ||
        (unit === "%" &&
          (entity.entity_id.toLowerCase().includes("battery") ||
            name.toLowerCase().includes("batter"))))
    ) {
      const parsed = Number.parseFloat(entity.state);
      if (Number.isFinite(parsed)) {
        level = parsed;
      }
    } else if (typeof attrs.battery_level === "number") {
      level = attrs.battery_level;
    } else if (typeof attrs.battery === "number") {
      level = attrs.battery;
    }

    if (
      level !== null &&
      level >= 0 &&
      level <= warningThreshold &&
      !seen.has(entity.entity_id)
    ) {
      seen.add(entity.entity_id);
      findings.push({
        entityId: entity.entity_id,
        name,
        levelPercent: Math.round(level),
        severity: level <= criticalThreshold ? "critical" : "warning",
      });
    }
  }

  return findings.sort((a, b) => a.levelPercent - b.levelPercent);
}

function isIpv4PrivateOrLoopback(host: string): {
  isIpv4: boolean;
  loopback: boolean;
  privateLan: boolean;
} {
  const match = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/.exec(host);
  if (!match) {
    return { isIpv4: false, loopback: false, privateLan: false };
  }
  const octets = match.slice(1).map((n) => Number.parseInt(n, 10));
  if (octets.some((o) => o < 0 || o > 255)) {
    return { isIpv4: false, loopback: false, privateLan: false };
  }
  const [a, b] = octets;
  const loopback = a === 127;
  const privateLan =
    a === 10 ||
    (a === 172 && b >= 16 && b <= 31) ||
    (a === 192 && b === 168) ||
    (a === 169 && b === 254);
  return { isIpv4: true, loopback, privateLan };
}

/**
 * Audite le chiffrement de l'URL Home Assistant (détecte HTTP non chiffré hors loopback).
 */
export function auditHomeAssistantUrl(rawUrl?: string | null): UrlSecurityAudit {
  const trimmed = (rawUrl ?? "").trim();
  if (!trimmed) {
    return {
      url: "",
      severity: "unconfigured",
      title: "URL Home Assistant non configurée",
      details: "Configurez votre serveur Home Assistant dans les Paramètres.",
    };
  }

  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    return {
      url: trimmed,
      severity: "critical",
      title: "URL Home Assistant invalide",
      details: `L'adresse « ${trimmed} » n'est pas une URL HTTP/HTTPS valide.`,
    };
  }

  if (parsed.protocol === "https:") {
    return {
      url: trimmed,
      severity: "ok",
      title: "Connexion chiffrée (HTTPS / WSS)",
      details: `Votre jeton d'accès transite via TLS vers ${parsed.hostname}.`,
    };
  }

  const hostname = parsed.hostname.toLowerCase();
  const v4 = isIpv4PrivateOrLoopback(hostname);

  if (
    hostname === "localhost" ||
    hostname === "::1" ||
    hostname === "[::1]" ||
    v4.loopback
  ) {
    return {
      url: trimmed,
      severity: "ok",
      title: "HTTP local (loopback uniquement)",
      details: `Le trafic reste confiné sur cette machine (${hostname}) sans traverser le réseau.`,
    };
  }

  if (v4.privateLan || hostname.endsWith(".local")) {
    return {
      url: trimmed,
      severity: "warning",
      title: "HTTP non chiffré sur le réseau local (LAN)",
      details: `Le jeton Home Assistant circule en clair sur le réseau local vers ${hostname}.`,
      recommendation:
        "Activez HTTPS (reverse proxy Caddy/Nginx ou certificat local) pour protéger le token sur le LAN.",
    };
  }

  return {
    url: trimmed,
    severity: "critical",
    title: "HTTP non chiffré vers un hôte externe",
    details: `Risque élevé : le jeton Home Assistant est envoyé en clair vers ${hostname} hors réseau privé.`,
    recommendation:
      "Basculez immédiatement sur une URL https:// ou utilisez un tunnel sécurisé (WireGuard / Tailscale).",
  };
}

function resolveRuleTargetEntities(
  rule: AutomationRule,
  groupsById: Map<string, DeviceGroup>,
  scenesById: Map<string, Scene>,
): string[] {
  const targets = new Set<string>();
  for (const action of rule.actions) {
    if (action.kind === "entity_set" && action.targetId) {
      targets.add(action.targetId);
    } else if (action.kind === "group_set" && action.targetId) {
      const group = groupsById.get(action.targetId);
      if (group) {
        for (const eid of group.entityIds) {
          targets.add(eid);
        }
      }
    } else if (action.kind === "run_scene" && action.targetId) {
      const scene = scenesById.get(action.targetId);
      if (scene) {
        for (const scAction of scene.actions) {
          targets.add(scAction.entityId);
        }
      }
    }
  }
  return Array.from(targets);
}

/**
 * Analyse le graphe des automatisations actives pour détecter les auto-boucles et cycles inter-règles.
 */
export function detectAutomationLoops(
  automations: AutomationRule[],
  groups: DeviceGroup[],
  scenes: Scene[],
): AutomationLoopFinding[] {
  const groupsById = new Map(groups.map((g) => [g.id, g]));
  const scenesById = new Map(scenes.map((s) => [s.id, s]));

  interface RuleEdge {
    rule: AutomationRule;
    fromEntity: string;
    toEntities: string[];
  }

  const activeEntityRules: RuleEdge[] = [];
  for (const rule of automations) {
    if (!rule.enabled) continue;
    if (rule.trigger.kind !== "entity_state" || !rule.trigger.entityId) continue;
    const toEntities = resolveRuleTargetEntities(rule, groupsById, scenesById);
    if (toEntities.length === 0) continue;
    activeEntityRules.push({
      rule,
      fromEntity: rule.trigger.entityId,
      toEntities,
    });
  }

  const findings: AutomationLoopFinding[] = [];
  const seenKeys = new Set<string>();

  // 1. Auto-boucles directes (une règle déclenchée par E qui agit sur E)
  for (const edge of activeEntityRules) {
    if (edge.toEntities.includes(edge.fromEntity)) {
      const key = `self:${edge.rule.id}:${edge.fromEntity}`;
      if (!seenKeys.has(key)) {
        seenKeys.add(key);
        findings.push({
          id: key,
          kind: "self_loop",
          ruleIds: [edge.rule.id],
          ruleNames: [edge.rule.name],
          entityIds: [edge.fromEntity],
          summary: `La règle « ${edge.rule.name} » se déclenche sur ${edge.fromEntity} et modifie cette même entité.`,
        });
      }
    }
  }

  // 2. Cycles multi-règles via DFS sur les règles
  const rulesByTriggerEntity = new Map<string, RuleEdge[]>();
  for (const edge of activeEntityRules) {
    const list = rulesByTriggerEntity.get(edge.fromEntity) ?? [];
    list.push(edge);
    rulesByTriggerEntity.set(edge.fromEntity, list);
  }

  const dfs = (
    startRuleId: string,
    current: RuleEdge,
    pathRules: RuleEdge[],
    visitedIds: Set<string>,
  ) => {
    for (const targetEntity of current.toEntities) {
      const nextRules = rulesByTriggerEntity.get(targetEntity) ?? [];
      for (const next of nextRules) {
        if (next.rule.id === startRuleId && pathRules.length >= 2) {
          const sortedIds = pathRules.map((e) => e.rule.id).sort().join("|");
          const key = `cycle:${sortedIds}`;
          if (!seenKeys.has(key)) {
            seenKeys.add(key);
            const names = pathRules.map((e) => e.rule.name);
            const entities = Array.from(
              new Set(pathRules.map((e) => e.fromEntity)),
            );
            findings.push({
              id: key,
              kind: "cycle",
              ruleIds: pathRules.map((e) => e.rule.id),
              ruleNames: names,
              entityIds: entities,
              summary: `Boucle potentielle détectée : ${names.join(" → ")} → ${names[0]}.`,
            });
          }
        } else if (!visitedIds.has(next.rule.id) && pathRules.length < 6) {
          visitedIds.add(next.rule.id);
          dfs(startRuleId, next, [...pathRules, next], visitedIds);
          visitedIds.delete(next.rule.id);
        }
      }
    }
  };

  for (const edge of activeEntityRules) {
    const visited = new Set<string>([edge.rule.id]);
    dfs(edge.rule.id, edge, [edge], visited);
  }

  return findings;
}

/**
 * Calcule les statistiques de latence WebSocket Home Assistant.
 */
export function evaluateLatencyStats(samples: number[]): LatencyStats {
  const valid = samples.filter((ms) => Number.isFinite(ms) && ms >= 0);
  if (valid.length === 0) {
    return {
      currentMs: null,
      averageMs: null,
      minMs: null,
      maxMs: null,
      status: "unknown",
    };
  }
  const currentMs = valid[valid.length - 1];
  const averageMs = Math.round(
    valid.reduce((acc, v) => acc + v, 0) / valid.length,
  );
  const minMs = Math.min(...valid);
  const maxMs = Math.max(...valid);
  const status =
    currentMs < 40 ? "excellent" : currentMs < 120 ? "good" : "degraded";
  return { currentMs, averageMs, minMs, maxMs, status };
}

/**
 * Calcule un score synthétique de santé & sécurité (0 à 100).
 */
export function computeWatchtowerScore(input: {
  offlineCount: number;
  criticalBatteryCount: number;
  warningBatteryCount: number;
  urlSeverity: UrlSecurityAudit["severity"];
  mqttAnonymousAllowed: boolean;
  automationLoopCount: number;
}): WatchtowerScoreResult {
  let score = 100;
  let criticalCount = 0;
  let warningCount = 0;

  if (input.urlSeverity === "critical") {
    score -= 30;
    criticalCount += 1;
  } else if (input.urlSeverity === "warning") {
    score -= 10;
    warningCount += 1;
  }

  if (input.mqttAnonymousAllowed) {
    score -= 30;
    criticalCount += 1;
  }

  if (input.automationLoopCount > 0) {
    score -= Math.min(24, input.automationLoopCount * 12);
    warningCount += input.automationLoopCount;
  }

  if (input.offlineCount > 0) {
    score -= Math.min(20, input.offlineCount * 5);
    warningCount += input.offlineCount;
  }

  if (input.criticalBatteryCount > 0) {
    score -= Math.min(18, input.criticalBatteryCount * 6);
    criticalCount += input.criticalBatteryCount;
  }

  if (input.warningBatteryCount > 0) {
    score -= Math.min(10, input.warningBatteryCount * 3);
    warningCount += input.warningBatteryCount;
  }

  const clamped = Math.max(0, Math.min(100, score));
  const grade =
    criticalCount > 0 || clamped < 60
      ? "critical"
      : warningCount > 0 || clamped < 85
        ? "attention"
        : "healthy";

  return {
    score: clamped,
    grade,
    criticalCount,
    warningCount,
  };
}

/**
 * Ajoute une entrée horodatée au journal d'audit local (ordre antéchronologique, plafonné).
 */
export function appendActivityLog(
  entries: ActivityLogEntry[],
  input: ActivityLogInput,
  now: Date = new Date(),
): ActivityLogEntry[] {
  const entry: ActivityLogEntry = {
    id: `${now.getTime()}-${Math.random().toString(36).slice(2, 8)}`,
    timestamp: now.toISOString(),
    source: input.source,
    action: input.action,
    target: input.target,
    details: input.details,
    status: input.status ?? "success",
  };
  return [entry, ...entries].slice(0, MAX_ACTIVITY_LOG_ENTRIES);
}

/**
 * Filtre le journal d'audit local par source, statut et texte libre.
 */
export function filterActivityLogs(
  entries: ActivityLogEntry[],
  filter: ActivityLogFilter,
): ActivityLogEntry[] {
  const query = (filter.query ?? "").trim().toLowerCase();
  return entries.filter((entry) => {
    if (filter.source && filter.source !== "all" && entry.source !== filter.source) {
      return false;
    }
    if (filter.status && filter.status !== "all" && entry.status !== filter.status) {
      return false;
    }
    if (query) {
      const haystack = `${entry.action} ${entry.target} ${entry.details ?? ""} ${ACTIVITY_LOG_SOURCE_LABELS[entry.source]}`.toLowerCase();
      if (!haystack.includes(query)) return false;
    }
    return true;
  });
}

export function loadActivityLogFromStorage(): ActivityLogEntry[] {
  try {
    const raw = window.localStorage.getItem(ACTIVITY_LOG_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.slice(0, MAX_ACTIVITY_LOG_ENTRIES) as ActivityLogEntry[];
  } catch {
    return [];
  }
}

export function saveActivityLogToStorage(entries: ActivityLogEntry[]): void {
  try {
    window.localStorage.setItem(
      ACTIVITY_LOG_STORAGE_KEY,
      JSON.stringify(entries.slice(0, MAX_ACTIVITY_LOG_ENTRIES)),
    );
  } catch {
    // Stockage local indisponible ou plein : on ignore silencieusement.
  }
}
