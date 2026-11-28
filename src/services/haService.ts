import { invoke } from "@tauri-apps/api/core";
import type {
  HaConnectionTestResult,
  HaCredentialsStatus,
  HaEntity,
  HaWsCredentials,
} from "../types/ha";

export async function getHaCredentialsStatus(): Promise<HaCredentialsStatus> {
  return invoke<HaCredentialsStatus>("get_ha_credentials_status");
}

export async function getHaWsCredentials(): Promise<HaWsCredentials | null> {
  return invoke<HaWsCredentials | null>("get_ha_ws_credentials");
}

export async function saveHaCredentials(
  url: string,
  token?: string,
): Promise<HaCredentialsStatus> {
  return invoke<HaCredentialsStatus>("save_ha_credentials", {
    url,
    token: token && token.trim().length > 0 ? token.trim() : null,
  });
}

export async function clearHaCredentials(): Promise<void> {
  await invoke("clear_ha_credentials");
}

export async function testHaConnection(
  url: string,
  token?: string,
): Promise<HaConnectionTestResult> {
  return invoke<HaConnectionTestResult>("test_ha_connection", {
    url,
    token: token && token.trim().length > 0 ? token.trim() : null,
  });
}

export async function callHaService(
  domain: string,
  service: string,
  serviceData?: Record<string, unknown>,
): Promise<unknown> {
  return invoke("call_ha_service", {
    domain,
    service,
    serviceData: serviceData ?? {},
  });
}

export async function getHaStates(): Promise<HaEntity[]> {
  return invoke<HaEntity[]>("get_ha_states");
}
