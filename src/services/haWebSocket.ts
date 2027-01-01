import type {
  HaArea,
  HaDeviceRegistryEntry,
  HaEntity,
  HaEntityRegistryEntry,
} from "../types/ha";
import type { HaConnectionStatus } from "../types/navigation";

export const DEFAULT_COMMAND_TIMEOUT_MS = 10_000;
export const DEFAULT_PING_TIMEOUT_MS = 5_000;

export interface HaInitialData {
  entities: Record<string, HaEntity>;
  areas: Record<string, HaArea>;
  entityAreaMap: Record<string, string>;
}

export interface HaWebSocketCallbacks {
  onStatusChange: (status: HaConnectionStatus, errorMessage?: string | null) => void;
  onVersion: (version: string) => void;
  onInitialData: (data: HaInitialData) => void;
  onEntityChanged: (entityId: string, newState: HaEntity | null) => void;
}

export interface HaWebSocketOptions {
  commandTimeoutMs?: number;
  pingTimeoutMs?: number;
}

interface PendingRequest {
  resolve: (result: unknown) => void;
  reject: (err: Error) => void;
  timer: number;
}

interface BufferedStateEvent {
  entityId: string;
  newState: HaEntity | null;
}

interface HaWsMessage {
  id?: number;
  type: string;
  ha_version?: string;
  message?: string;
  success?: boolean;
  result?: unknown;
  error?: { code?: string; message?: string };
  event?: {
    event_type?: string;
    data?: {
      entity_id?: string;
      new_state?: HaEntity | null;
    };
  };
}

export function toWebSocketUrl(httpUrl: string): string {
  const cleaned = httpUrl.trim().replace(/\/+$/, "");
  if (cleaned.startsWith("https://")) {
    return `wss://${cleaned.slice("https://".length)}/api/websocket`;
  }
  if (cleaned.startsWith("http://")) {
    return `ws://${cleaned.slice("http://".length)}/api/websocket`;
  }
  throw new Error("URL Home Assistant invalide pour WebSocket.");
}

export class HaWebSocketClient {
  private readonly wsUrl: string;
  private readonly token: string;
  private readonly callbacks: HaWebSocketCallbacks;
  private readonly commandTimeoutMs: number;
  private readonly pingTimeoutMs: number;

  private socket: WebSocket | null = null;
  private disposed = false;
  private syncing = false;
  private bufferedEvents: BufferedStateEvent[] = [];
  private nextId = 1;
  private reconnectAttempt = 0;
  private reconnectTimer: number | null = null;
  private pending = new Map<number, PendingRequest>();

  constructor(
    url: string,
    token: string,
    callbacks: HaWebSocketCallbacks,
    options: HaWebSocketOptions = {},
  ) {
    this.wsUrl = toWebSocketUrl(url);
    this.token = token;
    this.callbacks = callbacks;
    this.commandTimeoutMs =
      options.commandTimeoutMs ?? DEFAULT_COMMAND_TIMEOUT_MS;
    this.pingTimeoutMs = options.pingTimeoutMs ?? DEFAULT_PING_TIMEOUT_MS;
  }

  public connect(): void {
    if (this.disposed) return;
    this.clearReconnectTimer();
    this.openSocket();
  }

  public getPendingCount(): number {
    return this.pending.size;
  }

  public async ping(timeoutMs = this.pingTimeoutMs): Promise<number> {
    const sock = this.socket;
    if (!sock || sock.readyState !== WebSocket.OPEN) {
      throw new Error("WebSocket non connecté.");
    }
    const start = performance.now();
    try {
      await this.sendCommand("ping", {}, timeoutMs);
      return Math.max(1, Math.round(performance.now() - start));
    } catch (err: unknown) {
      if (!this.disposed && this.socket === sock) {
        this.forceReconnect(
          "Home Assistant ne répond plus au ping. Reconnexion en cours...",
        );
      }
      throw err;
    }
  }

  public disconnect(): void {
    this.disposed = true;
    this.syncing = false;
    this.bufferedEvents = [];
    this.clearReconnectTimer();
    this.rejectAllPending("Connexion WebSocket fermée.");
    this.closeCurrentSocket();
    this.callbacks.onStatusChange("disconnected", null);
  }

  private closeCurrentSocket(): void {
    if (!this.socket) return;
    const sock = this.socket;
    this.socket = null;
    sock.onopen = null;
    sock.onmessage = null;
    sock.onerror = null;
    sock.onclose = null;
    if (
      sock.readyState === WebSocket.OPEN ||
      sock.readyState === WebSocket.CONNECTING
    ) {
      sock.close();
    }
  }

  private forceReconnect(reason: string): void {
    if (this.disposed) return;
    this.syncing = false;
    this.bufferedEvents = [];
    this.closeCurrentSocket();
    this.rejectAllPending(reason);
    this.scheduleReconnect(reason);
  }

  private openSocket(): void {
    if (this.disposed) return;
    this.syncing = false;
    this.bufferedEvents = [];
    this.callbacks.onStatusChange("reconnecting", null);

    let sock: WebSocket;
    try {
      sock = new WebSocket(this.wsUrl);
    } catch (err: unknown) {
      this.scheduleReconnect(`Impossible d'ouvrir le WebSocket : ${String(err)}`);
      return;
    }

    this.socket = sock;

    sock.onmessage = (event: MessageEvent) => {
      if (this.disposed || this.socket !== sock) return;
      this.handleMessage(sock, String(event.data));
    };

    sock.onerror = () => {
      // L'événement onclose gère la reconnexion avec backoff.
    };

    sock.onclose = () => {
      if (this.disposed || this.socket !== sock) return;
      this.socket = null;
      this.syncing = false;
      this.bufferedEvents = [];
      this.rejectAllPending("Connexion interrompue.");
      this.scheduleReconnect(
        "Connexion interrompue avec Home Assistant. Tentative de reconnexion...",
      );
    };
  }

  private handleMessage(sock: WebSocket, raw: string): void {
    let msg: HaWsMessage;
    try {
      msg = JSON.parse(raw) as HaWsMessage;
    } catch {
      return;
    }

    if (msg.type === "auth_required") {
      if (msg.ha_version) {
        this.callbacks.onVersion(msg.ha_version);
      }
      this.sendRaw({ type: "auth", access_token: this.token });
      return;
    }

    if (msg.type === "auth_ok") {
      if (msg.ha_version) {
        this.callbacks.onVersion(msg.ha_version);
      }
      this.reconnectAttempt = 0;
      this.syncing = true;
      this.bufferedEvents = [];
      // Ne pas annoncer "connected" avant la fin complète de bootstrapSession().
      this.callbacks.onStatusChange("syncing", null);
      void this.bootstrapSession(sock);
      return;
    }

    if (msg.type === "auth_invalid") {
      this.disposed = true;
      this.syncing = false;
      this.bufferedEvents = [];
      this.clearReconnectTimer();
      this.rejectAllPending("Jeton d'accès refusé.");
      this.closeCurrentSocket();
      this.callbacks.onStatusChange(
        "disconnected",
        "Jeton d'accès refusé par Home Assistant. Vérifiez votre token dans Paramètres.",
      );
      return;
    }

    if (msg.type === "pong" && typeof msg.id === "number") {
      const entry = this.pending.get(msg.id);
      if (!entry) return;
      window.clearTimeout(entry.timer);
      this.pending.delete(msg.id);
      entry.resolve(true);
      return;
    }

    if (msg.type === "result" && typeof msg.id === "number") {
      const entry = this.pending.get(msg.id);
      if (!entry) return;
      window.clearTimeout(entry.timer);
      this.pending.delete(msg.id);
      if (msg.success) {
        entry.resolve(msg.result);
      } else {
        entry.reject(
          new Error(msg.error?.message ?? "Erreur de commande WebSocket Home Assistant."),
        );
      }
      return;
    }

    if (
      msg.type === "event" &&
      msg.event?.event_type === "state_changed" &&
      msg.event.data?.entity_id
    ) {
      const entityId = msg.event.data.entity_id;
      const newState = msg.event.data.new_state ?? null;
      if (this.syncing) {
        this.bufferedEvents.push({ entityId, newState });
      } else {
        this.callbacks.onEntityChanged(entityId, newState);
      }
    }
  }

  private async bootstrapSession(sock: WebSocket): Promise<void> {
    try {
      // 1. S'abonner AVANT de lire get_states pour ne perdre aucun événement en transit.
      await this.sendCommand("subscribe_events", { event_type: "state_changed" });
      if (this.disposed || this.socket !== sock) return;

      // 2. Charger l'état initial (obligatoire) et les registres (optionnels).
      const [statesRes, areasRes, entityRegRes, deviceRegRes] = await Promise.allSettled([
        this.sendCommand("get_states"),
        this.sendCommand("config/area_registry/list"),
        this.sendCommand("config/entity_registry/list"),
        this.sendCommand("config/device_registry/list"),
      ]);

      if (this.disposed || this.socket !== sock) return;

      if (statesRes.status !== "fulfilled" || !Array.isArray(statesRes.value)) {
        const reason =
          statesRes.status === "rejected"
            ? String(statesRes.reason)
            : "Réponse get_states invalide.";
        throw new Error(`Échec de synchronisation des états : ${reason}`);
      }

      const entities: Record<string, HaEntity> = {};
      for (const item of statesRes.value as HaEntity[]) {
        if (item && typeof item.entity_id === "string") {
          entities[item.entity_id] = item;
        }
      }

      const areas: Record<string, HaArea> = {};
      if (areasRes.status === "fulfilled" && Array.isArray(areasRes.value)) {
        for (const area of areasRes.value as HaArea[]) {
          if (area && typeof area.area_id === "string") {
            areas[area.area_id] = area;
          }
        }
      }

      const deviceAreas: Record<string, string> = {};
      if (deviceRegRes.status === "fulfilled" && Array.isArray(deviceRegRes.value)) {
        for (const dev of deviceRegRes.value as HaDeviceRegistryEntry[]) {
          if (dev && dev.id && dev.area_id) {
            deviceAreas[dev.id] = dev.area_id;
          }
        }
      }

      const entityAreaMap: Record<string, string> = {};
      if (entityRegRes.status === "fulfilled" && Array.isArray(entityRegRes.value)) {
        for (const reg of entityRegRes.value as HaEntityRegistryEntry[]) {
          if (!reg || !reg.entity_id) continue;
          const areaId =
            reg.area_id ?? (reg.device_id ? deviceAreas[reg.device_id] : undefined);
          if (areaId) {
            entityAreaMap[reg.entity_id] = areaId;
          }
        }
      }

      // 3. Publier l'état frais, rejouer les événements tamponnés, puis annoncer "connected".
      this.callbacks.onInitialData({ entities, areas, entityAreaMap });

      const pendingEvents = this.bufferedEvents;
      this.bufferedEvents = [];
      this.syncing = false;
      for (const ev of pendingEvents) {
        if (this.disposed || this.socket !== sock) return;
        this.callbacks.onEntityChanged(ev.entityId, ev.newState);
      }

      if (!this.disposed && this.socket === sock) {
        this.callbacks.onStatusChange("connected", null);
      }
    } catch (err: unknown) {
      if (!this.disposed && this.socket === sock) {
        this.forceReconnect(
          `Erreur d'initialisation temps réel : ${String(err)}`,
        );
      }
    }
  }

  private sendCommand(
    type: string,
    payload: Record<string, unknown> = {},
    timeoutMs = this.commandTimeoutMs,
  ): Promise<unknown> {
    if (!this.socket || this.socket.readyState !== WebSocket.OPEN) {
      return Promise.reject(new Error("WebSocket non connecté."));
    }
    const id = this.nextId++;
    return new Promise((resolve, reject) => {
      const timer = window.setTimeout(() => {
        if (this.pending.delete(id)) {
          reject(
            new Error(
              `Délai dépassé pour la commande WebSocket '${type}' (${timeoutMs} ms).`,
            ),
          );
        }
      }, timeoutMs);
      this.pending.set(id, { resolve, reject, timer });
      this.sendRaw({ id, type, ...payload });
    });
  }

  private sendRaw(payload: Record<string, unknown>): void {
    if (this.socket && this.socket.readyState === WebSocket.OPEN) {
      this.socket.send(JSON.stringify(payload));
    }
  }

  private scheduleReconnect(reason: string): void {
    if (this.disposed) return;
    const baseMs = Math.min(30_000, 1_000 * 2 ** this.reconnectAttempt);
    const jitterMs = Math.floor(Math.random() * 500);
    this.reconnectAttempt = Math.min(this.reconnectAttempt + 1, 6);
    this.callbacks.onStatusChange("reconnecting", reason);
    this.clearReconnectTimer();
    this.reconnectTimer = window.setTimeout(() => {
      this.reconnectTimer = null;
      this.openSocket();
    }, baseMs + jitterMs);
  }

  private clearReconnectTimer(): void {
    if (this.reconnectTimer !== null) {
      window.clearTimeout(this.reconnectTimer);
      this.reconnectTimer = null;
    }
  }

  private rejectAllPending(reason: string): void {
    const err = new Error(reason);
    this.pending.forEach((req) => {
      window.clearTimeout(req.timer);
      req.reject(err);
    });
    this.pending.clear();
  }
}
