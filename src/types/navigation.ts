export type NavPageId =
  | "dashboard"
  | "groups"
  | "automations"
  | "shortcuts"
  | "watchtower"
  | "settings";

export type HaConnectionStatus =
  | "connected"
  | "syncing"
  | "reconnecting"
  | "disconnected";

export type ToastSeverity = "success" | "error" | "info" | "warning";

export interface ToastMessage {
  id: string;
  severity: ToastSeverity;
  title: string;
  description?: string;
}
