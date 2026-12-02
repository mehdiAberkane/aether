import type {
  PaletteExecutePayload,
  PaletteSnapshot,
} from "../services/paletteService";
import {
  getEntityDomain,
  getEntityName,
  isEntityActive,
  isEntityToggleable,
} from "./haEntities";

function formatSensorDisplay(
  state: string,
  unit?: unknown,
): string {
  if (state === "unavailable") return "Indisponible";
  if (state === "unknown") return "Inconnu";
  if (typeof unit === "string" && unit.trim().length > 0) {
    return `${state} ${unit.trim()}`;
  }
  return state;
}

export interface ParsedCommandModifier {
  label: string;
  state?: "on" | "off";
  brightness?: number;
  colorTempKelvin?: number;
  rgbColor?: [number, number, number];
  isLightOnly?: boolean;
}

export interface PaletteResultItem {
  id: string;
  kind: "group" | "scene" | "entity" | "sensor" | "app";
  title: string;
  subtitle: string;
  statusText: string;
  isActive: boolean;
  actionPreview: string;
  score: number;
  payload: PaletteExecutePayload | null;
}

const COLOR_TEMP_KEYWORDS: Record<string, { kelvin: number; label: string }> = {
  chaud: { kelvin: 2700, label: "Blanc chaud (2700 K)" },
  warm: { kelvin: 2700, label: "Blanc chaud (2700 K)" },
  doux: { kelvin: 2700, label: "Blanc chaud (2700 K)" },
  neutre: { kelvin: 4000, label: "Blanc neutre (4000 K)" },
  blanc: { kelvin: 4000, label: "Blanc neutre (4000 K)" },
  froid: { kelvin: 6500, label: "Blanc froid (6500 K)" },
  cold: { kelvin: 6500, label: "Blanc froid (6500 K)" },
  jour: { kelvin: 5500, label: "Lumière du jour (5500 K)" },
};

const RGB_KEYWORDS: Record<
  string,
  { rgb: [number, number, number]; label: string }
> = {
  rouge: { rgb: [255, 32, 32], label: "Couleur Rouge" },
  red: { rgb: [255, 32, 32], label: "Couleur Rouge" },
  bleu: { rgb: [56, 189, 248], label: "Couleur Bleu" },
  blue: { rgb: [56, 189, 248], label: "Couleur Bleu" },
  vert: { rgb: [34, 197, 94], label: "Couleur Vert" },
  green: { rgb: [34, 197, 94], label: "Couleur Vert" },
  violet: { rgb: [168, 85, 247], label: "Couleur Violet" },
  purple: { rgb: [168, 85, 247], label: "Couleur Violet" },
  orange: { rgb: [255, 145, 30], label: "Couleur Orange" },
  ambre: { rgb: [255, 160, 40], label: "Couleur Ambre" },
  rose: { rgb: [244, 114, 182], label: "Couleur Rose" },
  pink: { rgb: [244, 114, 182], label: "Couleur Rose" },
  cyan: { rgb: [34, 211, 238], label: "Couleur Cyan" },
};

function stripAccents(input: string): string {
  return input
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase();
}

/**
 * Score flou (fuzzy) : privilégie correspondance exacte > préfixe de mot > sous-chaîne > sous-séquence ordonnée.
 */
export function fuzzyScore(query: string, candidate: string): number {
  const q = stripAccents(query.trim());
  if (!q) return 1;
  const c = stripAccents(candidate);
  if (!c) return 0;

  if (c === q) return 1000;
  if (c.startsWith(q)) return 850 - (c.length - q.length);

  const idx = c.indexOf(q);
  if (idx !== -1) {
    const isWordBoundary = idx === 0 || /[\s._-]/.test(c[idx - 1]);
    return (isWordBoundary ? 700 : 520) - idx;
  }

  // Tous les mots de la requête apparaissent dans le candidat
  const words = q.split(/\s+/).filter(Boolean);
  if (words.length > 1 && words.every((w) => c.includes(w))) {
    return 600 - c.length;
  }

  // Sous-séquence floue ordonnée
  let qi = 0;
  let consecutive = 0;
  let bonus = 0;
  for (let ci = 0; ci < c.length && qi < q.length; ci += 1) {
    if (c[ci] === q[qi]) {
      qi += 1;
      consecutive += 1;
      bonus += consecutive * 12;
    } else {
      consecutive = 0;
    }
  }
  if (qi === q.length) {
    return 200 + bonus - (c.length - q.length);
  }
  return 0;
}

/**
 * Extrait un modificateur d'action en fin de requête :
 * - `bureau 35` / `bureau 35%` -> luminosité 35 %
 * - `bureau chaud` / `bureau 2700k` -> température 2700 K
 * - `bureau rouge` -> RGB rouge
 * - `prise imp off` / `bureau on` -> état explicite
 */
export function parseQuickCommand(rawQuery: string): {
  searchTerm: string;
  modifier: ParsedCommandModifier | null;
} {
  const trimmed = rawQuery.trim();
  if (!trimmed) {
    return { searchTerm: "", modifier: null };
  }

  const tokens = trimmed.split(/\s+/);
  if (tokens.length < 2) {
    return { searchTerm: trimmed, modifier: null };
  }

  const lastRaw = tokens[tokens.length - 1];
  const last = stripAccents(lastRaw);
  const rest = tokens.slice(0, -1).join(" ");

  // Pourcentage luminosité : 0..100 ou 0%..100%
  const pctMatch = last.match(/^(\d{1,3})%?$/);
  if (pctMatch) {
    const pct = Number(pctMatch[1]);
    if (pct >= 0 && pct <= 100) {
      if (pct === 0) {
        return {
          searchTerm: rest,
          modifier: { label: "Éteindre (0 %)", state: "off" },
        };
      }
      const brightness = Math.max(1, Math.min(255, Math.round((pct / 100) * 255)));
      return {
        searchTerm: rest,
        modifier: {
          label: `Luminosité ${pct} %`,
          state: "on",
          brightness,
          isLightOnly: true,
        },
      };
    }
  }

  // Température explicite en Kelvin : ex. 2700k
  const kelvinMatch = last.match(/^(\d{4})k$/);
  if (kelvinMatch) {
    const kelvin = Number(kelvinMatch[1]);
    if (kelvin >= 1500 && kelvin <= 9000) {
      return {
        searchTerm: rest,
        modifier: {
          label: `${kelvin} K`,
          state: "on",
          colorTempKelvin: kelvin,
          isLightOnly: true,
        },
      };
    }
  }

  if (last === "on" || last === "allumer" || last === "allume") {
    return {
      searchTerm: rest,
      modifier: { label: "Allumer", state: "on" },
    };
  }
  if (last === "off" || last === "eteindre" || last === "eteins") {
    return {
      searchTerm: rest,
      modifier: { label: "Éteindre", state: "off" },
    };
  }

  if (COLOR_TEMP_KEYWORDS[last]) {
    const preset = COLOR_TEMP_KEYWORDS[last];
    return {
      searchTerm: rest,
      modifier: {
        label: preset.label,
        state: "on",
        colorTempKelvin: preset.kelvin,
        isLightOnly: true,
      },
    };
  }

  if (RGB_KEYWORDS[last]) {
    const preset = RGB_KEYWORDS[last];
    return {
      searchTerm: rest,
      modifier: {
        label: preset.label,
        state: "on",
        rgbColor: preset.rgb,
        isLightOnly: true,
      },
    };
  }

  return { searchTerm: trimmed, modifier: null };
}

export function buildPaletteResults(
  rawQuery: string,
  snapshot: PaletteSnapshot,
): PaletteResultItem[] {
  const { searchTerm, modifier } = parseQuickCommand(rawQuery);
  const normalizedTerm = stripAccents(searchTerm);
  const isSensorQuery =
    normalizedTerm === "temp" ||
    normalizedTerm === "temperature" ||
    normalizedTerm === "hum" ||
    normalizedTerm === "humidite" ||
    normalizedTerm === "capteur" ||
    normalizedTerm === "capteurs";

  const results: PaletteResultItem[] = [];

  // 1. Groupes
  for (const group of snapshot.groups) {
    const hasLight = group.entityIds.some(
      (id) => getEntityDomain(id) === "light",
    );
    if (modifier?.isLightOnly && !hasLight) continue;

    const score = searchTerm
      ? Math.max(
          fuzzyScore(searchTerm, group.name),
          fuzzyScore(searchTerm, `groupe ${group.name}`) - 20,
        )
      : 420;
    if (score <= 0) continue;

    const activeCount = group.entityIds.filter((id) => {
      const ent = snapshot.entities[id];
      return ent ? isEntityActive(ent) : false;
    }).length;
    const isActive = activeCount > 0;

    const payload: PaletteExecutePayload = modifier
      ? {
          kind: "group_set",
          targetId: group.id,
          state: modifier.state,
          brightness: modifier.brightness,
          colorTempKelvin: modifier.colorTempKelvin,
          rgbColor: modifier.rgbColor,
        }
      : {
          kind: "group_toggle",
          targetId: group.id,
        };

    results.push({
      id: `group:${group.id}`,
      kind: "group",
      title: group.name,
      subtitle: `Groupe · ${group.entityIds.length} appareil(s)`,
      statusText: `${activeCount}/${group.entityIds.length} allumé(s)`,
      isActive,
      actionPreview: modifier
        ? modifier.label
        : isActive
          ? "Éteindre le groupe"
          : "Allumer le groupe",
      score: score + 40,
      payload,
    });
  }

  // 2. Scènes (uniquement si aucun modificateur lumière/état n'est fourni)
  if (!modifier) {
    for (const scene of snapshot.scenes) {
      const score = searchTerm
        ? Math.max(
            fuzzyScore(searchTerm, scene.name),
            fuzzyScore(searchTerm, `scene ${scene.name}`) - 20,
          )
        : 380;
      if (score <= 0) continue;

      results.push({
        id: `scene:${scene.id}`,
        kind: "scene",
        title: scene.name,
        subtitle: `Scène · ${scene.actions.length} action(s)`,
        statusText: "Scène",
        isActive: false,
        actionPreview: "Lancer la scène",
        score: score + 30,
        payload: {
          kind: "run_scene",
          targetId: scene.id,
        },
      });
    }
  }

  // 3. Appareils pilotables & Capteurs
  for (const entity of Object.values(snapshot.entities)) {
    const domain = getEntityDomain(entity.entity_id);
    const name = getEntityName(entity);

    if (isEntityToggleable(entity)) {
      if (modifier?.isLightOnly && domain !== "light") continue;

      const score = searchTerm
        ? Math.max(
            fuzzyScore(searchTerm, name),
            fuzzyScore(searchTerm, entity.entity_id) - 30,
          )
        : 300;
      if (score <= 0) continue;

      const active = isEntityActive(entity);
      const payload: PaletteExecutePayload = modifier
        ? {
            kind: "entity_set",
            targetId: entity.entity_id,
            state: modifier.state,
            brightness: modifier.brightness,
            colorTempKelvin: modifier.colorTempKelvin,
            rgbColor: modifier.rgbColor,
          }
        : {
            kind: "entity_toggle",
            targetId: entity.entity_id,
          };

      results.push({
        id: `entity:${entity.entity_id}`,
        kind: "entity",
        title: name,
        subtitle: entity.entity_id,
        statusText: active ? "Allumé" : "Éteint",
        isActive: active,
        actionPreview: modifier
          ? modifier.label
          : active
            ? "Éteindre"
            : "Allumer",
        score,
        payload,
      });
    } else if (
      !modifier &&
      (domain === "sensor" || domain === "binary_sensor")
    ) {
      const deviceClass = String(entity.attributes.device_class ?? "");
      const matchesSensorShortcut =
        isSensorQuery &&
        (normalizedTerm.startsWith("capteur") ||
          deviceClass === "temperature" ||
          deviceClass === "humidity" ||
          stripAccents(name).includes("temp") ||
          stripAccents(name).includes("humid"));

      const score = matchesSensorShortcut
        ? 750
        : searchTerm
          ? Math.max(
              fuzzyScore(searchTerm, name),
              fuzzyScore(searchTerm, `${deviceClass} ${name}`) - 20,
            )
          : 0;

      if (score <= 0) continue;

      results.push({
        id: `sensor:${entity.entity_id}`,
        kind: "sensor",
        title: name,
        subtitle: entity.entity_id,
        statusText: formatSensorDisplay(
          entity.state,
          entity.attributes.unit_of_measurement,
        ),
        isActive: true,
        actionPreview: "Lecture en direct",
        score,
        payload: null,
      });
    }
  }

  // 4. Raccourci pour ouvrir la fenêtre principale Aether
  if (!modifier) {
    const openScore = searchTerm
      ? fuzzyScore(searchTerm, "ouvrir aether tableau de bord")
      : 100;
    if (openScore > 0) {
      results.push({
        id: "app:open-main",
        kind: "app",
        title: "Ouvrir Aether",
        subtitle: "Afficher la fenêtre principale du centre de contrôle",
        statusText: "Application",
        isActive: false,
        actionPreview: "Ouvrir",
        score: searchTerm ? openScore : 100,
        payload: { kind: "open_main" },
      });
    }
  }

  return results.sort((a, b) => b.score - a.score).slice(0, 12);
}
