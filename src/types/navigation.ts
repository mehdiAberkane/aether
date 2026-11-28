export type NavPageId =
  | "dashboard"
  | "groups"
  | "automations"
  | "shortcuts"
  | "settings";

export type HaConnectionStatus = "connected" | "reconnecting" | "disconnected";

export type ToastSeverity = "success" | "error" | "info" | "warning";

export interface ToastMessage {
  id: string;
  severity: ToastSeverity;
  title: string;
  description?: string;
}
