import type { HaArea, HaEntity } from "../types/ha";

export interface MockHomeAssistantDataset {
  version: string;
  entities: Record<string, HaEntity>;
  areas: Record<string, HaArea>;
  entityAreaMap: Record<string, string>;
}

export const MOCK_HA_VERSION = "2026.11-sandbox";

function makeMockEntity(
  entity_id: string,
  state: string,
  attributes: HaEntity["attributes"],
  timestamp: string,
): HaEntity {
  return {
    entity_id,
    state,
    attributes,
    last_changed: timestamp,
    last_updated: timestamp,
  };
}

function computeBureauPowerWatts(entities: Record<string, HaEntity>): number {
  let watts = 4.2; // veille de base
  if (entities["switch.meross_prise_ecran"]?.state === "on") {
    watts += 148.5;
  }
  const govee = entities["light.govee_ruban_bureau"];
  if (govee?.state === "on") {
    const pct =
      typeof govee.attributes.brightness === "number"
        ? govee.attributes.brightness / 255
        : 0.7;
    watts += Math.round(18 * pct * 10) / 10;
  }
  return Math.round(watts * 10) / 10;
}

function computeSalonPowerWatts(entities: Record<string, HaEntity>): number {
  let watts = 2.0;
  if (entities["switch.meross_prise_cafetiere"]?.state === "on") {
    watts += 920.0;
  }
  const yeelight = entities["light.yeelight_plafonnier_salon"];
  if (yeelight?.state === "on") {
    const pct =
      typeof yeelight.attributes.brightness === "number"
        ? yeelight.attributes.brightness / 255
        : 0.8;
    watts += Math.round(24 * pct * 10) / 10;
  }
  return Math.round(watts * 10) / 10;
}

export function createMockHomeAssistantDataset(
  now: Date = new Date(),
): MockHomeAssistantDataset {
  const ts = now.toISOString();

  const areas: Record<string, HaArea> = {
    area_bureau: { area_id: "area_bureau", name: "Bureau" },
    area_salon: { area_id: "area_salon", name: "Salon" },
    area_chambre: { area_id: "area_chambre", name: "Chambre" },
  };

  const entities: Record<string, HaEntity> = {
    "light.govee_ruban_bureau": makeMockEntity(
      "light.govee_ruban_bureau",
      "on",
      {
        friendly_name: "Govee Ruban LED Bureau",
        brightness: 204,
        rgb_color: [56, 189, 248],
        supported_color_modes: ["rgb", "color_temp"],
        min_color_temp_kelvin: 2000,
        max_color_temp_kelvin: 6500,
      },
      ts,
    ),
    "light.yeelight_plafonnier_salon": makeMockEntity(
      "light.yeelight_plafonnier_salon",
      "on",
      {
        friendly_name: "Yeelight Plafonnier Salon",
        brightness: 180,
        color_temp_kelvin: 3400,
        supported_color_modes: ["color_temp", "rgb"],
        min_color_temp_kelvin: 2700,
        max_color_temp_kelvin: 6500,
      },
      ts,
    ),
    "light.yeelight_chevet_chambre": makeMockEntity(
      "light.yeelight_chevet_chambre",
      "off",
      {
        friendly_name: "Yeelight Lampe Chevet",
        brightness: 90,
        color_temp_kelvin: 2700,
        supported_color_modes: ["color_temp", "rgb"],
        min_color_temp_kelvin: 2200,
        max_color_temp_kelvin: 5000,
      },
      ts,
    ),
    "switch.meross_prise_ecran": makeMockEntity(
      "switch.meross_prise_ecran",
      "on",
      {
        friendly_name: "Meross Prise Écrans PC",
        device_class: "outlet",
      },
      ts,
    ),
    "switch.meross_prise_cafetiere": makeMockEntity(
      "switch.meross_prise_cafetiere",
      "off",
      {
        friendly_name: "Meross Prise Cafetière",
        device_class: "outlet",
      },
      ts,
    ),
    "sensor.meross_puissance_bureau": makeMockEntity(
      "sensor.meross_puissance_bureau",
      "0",
      {
        friendly_name: "Meross Conso Bureau",
        device_class: "power",
        unit_of_measurement: "W",
      },
      ts,
    ),
    "sensor.meross_puissance_salon": makeMockEntity(
      "sensor.meross_puissance_salon",
      "0",
      {
        friendly_name: "Meross Conso Salon",
        device_class: "power",
        unit_of_measurement: "W",
      },
      ts,
    ),
    "sensor.meross_energie_bureau": makeMockEntity(
      "sensor.meross_energie_bureau",
      "2.84",
      {
        friendly_name: "Meross Énergie Bureau (jour)",
        device_class: "energy",
        unit_of_measurement: "kWh",
      },
      ts,
    ),
    "sensor.switchbot_temperature_bureau": makeMockEntity(
      "sensor.switchbot_temperature_bureau",
      "21.6",
      {
        friendly_name: "SwitchBot Température Bureau",
        device_class: "temperature",
        unit_of_measurement: "°C",
      },
      ts,
    ),
    "sensor.switchbot_humidite_bureau": makeMockEntity(
      "sensor.switchbot_humidite_bureau",
      "46",
      {
        friendly_name: "SwitchBot Humidité Bureau",
        device_class: "humidity",
        unit_of_measurement: "%",
      },
      ts,
    ),
    "binary_sensor.switchbot_porte_entree": makeMockEntity(
      "binary_sensor.switchbot_porte_entree",
      "off",
      {
        friendly_name: "SwitchBot Contact Porte",
        device_class: "door",
      },
      ts,
    ),
    "media_player.enceinte_bureau": makeMockEntity(
      "media_player.enceinte_bureau",
      "paused",
      {
        friendly_name: "Enceinte Bureau",
        media_title: "Lo-Fi Coding Beats (Simulé)",
        volume_level: 0.45,
      },
      ts,
    ),
    "sun.sun": makeMockEntity(
      "sun.sun",
      "above_horizon",
      {
        friendly_name: "Soleil",
        elevation: 28.4,
      },
      ts,
    ),
    "zone.home": makeMockEntity(
      "zone.home",
      "1",
      {
        friendly_name: "Maison",
      },
      ts,
    ),
  };

  entities["sensor.meross_puissance_bureau"] = {
    ...entities["sensor.meross_puissance_bureau"],
    state: String(computeBureauPowerWatts(entities)),
  };
  entities["sensor.meross_puissance_salon"] = {
    ...entities["sensor.meross_puissance_salon"],
    state: String(computeSalonPowerWatts(entities)),
  };

  const entityAreaMap: Record<string, string> = {
    "light.govee_ruban_bureau": "area_bureau",
    "switch.meross_prise_ecran": "area_bureau",
    "sensor.meross_puissance_bureau": "area_bureau",
    "sensor.switchbot_temperature_bureau": "area_bureau",
    "sensor.switchbot_humidite_bureau": "area_bureau",
    "media_player.enceinte_bureau": "area_bureau",
    "light.yeelight_plafonnier_salon": "area_salon",
    "switch.meross_prise_cafetiere": "area_salon",
    "sensor.meross_puissance_salon": "area_salon",
    "binary_sensor.switchbot_porte_entree": "area_salon",
    "light.yeelight_chevet_chambre": "area_chambre",
  };

  return {
    version: MOCK_HA_VERSION,
    entities,
    areas,
    entityAreaMap,
  };
}

/**
 * Applique localement un appel de service Home Assistant sur le parc virtuel
 * et met à jour les capteurs de puissance simulés.
 */
export function applyMockHaService(
  currentEntities: Record<string, HaEntity>,
  domain: string,
  service: string,
  serviceData?: Record<string, unknown>,
  now: Date = new Date(),
): Record<string, HaEntity> {
  const rawId = serviceData?.entity_id;
  const targetIds = Array.isArray(rawId)
    ? rawId.filter((v): v is string => typeof v === "string")
    : typeof rawId === "string"
      ? [rawId]
      : [];

  if (targetIds.length === 0) {
    return currentEntities;
  }

  const ts = now.toISOString();
  let changed = false;
  const next: Record<string, HaEntity> = { ...currentEntities };

  for (const entityId of targetIds) {
    const cur = next[entityId];
    if (!cur) continue;

    let nextState = cur.state;
    const nextAttrs: HaEntity["attributes"] = { ...cur.attributes };

    if (service === "turn_on") {
      nextState = "on";
      if (domain === "light") {
        if (typeof serviceData?.brightness === "number") {
          nextAttrs.brightness = Math.max(
            1,
            Math.min(255, Math.round(serviceData.brightness)),
          );
        }
        if (
          Array.isArray(serviceData?.rgb_color) &&
          serviceData.rgb_color.length === 3
        ) {
          nextAttrs.rgb_color = serviceData.rgb_color as [number, number, number];
        }
        if (typeof serviceData?.color_temp_kelvin === "number") {
          nextAttrs.color_temp_kelvin = Math.round(serviceData.color_temp_kelvin);
        }
      }
    } else if (service === "turn_off") {
      nextState = "off";
    } else if (service === "toggle") {
      nextState = cur.state === "on" ? "off" : "on";
    } else if (domain === "media_player" && service === "media_play_pause") {
      nextState = cur.state === "playing" ? "paused" : "playing";
    } else if (
      domain === "media_player" &&
      service === "volume_set" &&
      typeof serviceData?.volume_level === "number"
    ) {
      nextAttrs.volume_level = Math.max(
        0,
        Math.min(1, Number(serviceData.volume_level)),
      );
    }

    next[entityId] = {
      ...cur,
      state: nextState,
      attributes: nextAttrs,
      last_changed: nextState !== cur.state ? ts : cur.last_changed,
      last_updated: ts,
    };
    changed = true;
  }

  if (!changed) {
    return currentEntities;
  }

  if (next["sensor.meross_puissance_bureau"]) {
    const watts = String(computeBureauPowerWatts(next));
    if (next["sensor.meross_puissance_bureau"].state !== watts) {
      next["sensor.meross_puissance_bureau"] = {
        ...next["sensor.meross_puissance_bureau"],
        state: watts,
        last_changed: ts,
        last_updated: ts,
      };
    }
  }

  if (next["sensor.meross_puissance_salon"]) {
    const watts = String(computeSalonPowerWatts(next));
    if (next["sensor.meross_puissance_salon"].state !== watts) {
      next["sensor.meross_puissance_salon"] = {
        ...next["sensor.meross_puissance_salon"],
        state: watts,
        last_changed: ts,
        last_updated: ts,
      };
    }
  }

  return next;
}
