export interface HaEntityAttributes {
  friendly_name?: string;
  icon?: string;
  unit_of_measurement?: string;
  device_class?: string;
  brightness?: number;
  color_temp_kelvin?: number;
  min_color_temp_kelvin?: number;
  max_color_temp_kelvin?: number;
  rgb_color?: [number, number, number];
  supported_color_modes?: string[];
  [key: string]: unknown;
}

export interface HaEntity {
  entity_id: string;
  state: string;
  attributes: HaEntityAttributes;
  last_changed: string;
  last_updated: string;
}

export interface HaArea {
  area_id: string;
  name: string;
  icon?: string | null;
}

export interface HaEntityRegistryEntry {
  entity_id: string;
  area_id?: string | null;
  device_id?: string | null;
  disabled_by?: string | null;
  icon?: string | null;
  name?: string | null;
}

export interface HaDeviceRegistryEntry {
  id: string;
  area_id?: string | null;
  name?: string | null;
  name_by_user?: string | null;
  manufacturer?: string | null;
  model?: string | null;
}

export interface HaCredentialsStatus {
  url: string;
  hasToken: boolean;
  tokenPreview: string | null;
}

export interface HaWsCredentials {
  url: string;
  token: string;
}

export interface HaConnectionTestResult {
  ok: boolean;
  url: string;
  version: string;
  locationName: string;
  entityCount: number;
}
