import { invoke } from "@tauri-apps/api/core";
import { isTauriRuntime } from "../utils/runtime";

export type MqttProbeStatus =
  | "anonymous_allowed"
  | "auth_required"
  | "unreachable"
  | "protocol_error";

export interface MqttProbeResult {
  host: string;
  port: number;
  status: MqttProbeStatus;
  returnCode: number | null;
  latencyMs: number | null;
  message: string;
}

export async function probeMqttAnonymous(
  host: string,
  port: number,
  mockMode = false,
): Promise<MqttProbeResult> {
  if (mockMode || !isTauriRuntime()) {
    return {
      host: host.trim() || "127.0.0.1",
      port,
      status: "auth_required",
      returnCode: 0x05,
      latencyMs: 6,
      message:
        "Simulation (Bac à sable / Web) : le broker MQTT refuse les connexions anonymes (code retour 0x05).",
    };
  }
  return invoke<MqttProbeResult>("probe_mqtt_anonymous", { host, port });
}
