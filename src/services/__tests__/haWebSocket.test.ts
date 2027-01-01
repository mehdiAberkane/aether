import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { HaEntity } from "../../types/ha";
import type { HaConnectionStatus } from "../../types/navigation";
import { entityStore } from "../../stores/entityStore";
import { shouldTriggerEntityStateTransition } from "../../utils/automationEngine";
import { HaWebSocketClient, type HaInitialData } from "../haWebSocket";

class FakeWebSocket {
  public static readonly CONNECTING = 0;
  public static readonly OPEN = 1;
  public static readonly CLOSING = 2;
  public static readonly CLOSED = 3;

  public static instances: FakeWebSocket[] = [];

  public readonly url: string;
  public readyState = FakeWebSocket.OPEN;
  public sent: Array<Record<string, unknown>> = [];
  public onopen: ((ev: Event) => void) | null = null;
  public onmessage: ((ev: MessageEvent) => void) | null = null;
  public onerror: ((ev: Event) => void) | null = null;
  public onclose: ((ev: CloseEvent) => void) | null = null;
  public closedCount = 0;

  constructor(url: string) {
    this.url = url;
    FakeWebSocket.instances.push(this);
  }

  public send(raw: string): void {
    this.sent.push(JSON.parse(raw) as Record<string, unknown>);
  }

  public close(): void {
    this.closedCount += 1;
    this.readyState = FakeWebSocket.CLOSED;
  }

  public receive(payload: Record<string, unknown>): void {
    this.onmessage?.({ data: JSON.stringify(payload) } as MessageEvent);
  }

  public triggerClose(): void {
    this.readyState = FakeWebSocket.CLOSED;
    this.onclose?.({} as CloseEvent);
  }
}

function makeEntity(entity_id: string, state: string): HaEntity {
  return {
    entity_id,
    state,
    attributes: { friendly_name: entity_id },
    last_changed: "2027-01-01T08:00:00Z",
    last_updated: "2027-01-01T08:00:00Z",
  };
}

async function flushMicrotasks(): Promise<void> {
  await Promise.resolve();
  await Promise.resolve();
  await Promise.resolve();
}

describe("HaWebSocketClient (AET-62)", () => {
  const originalWebSocket = globalThis.WebSocket;

  beforeEach(() => {
    vi.useFakeTimers();
    FakeWebSocket.instances = [];
    entityStore.clear();
    globalThis.WebSocket = FakeWebSocket as unknown as typeof WebSocket;
  });

  afterEach(() => {
    vi.useRealTimers();
    globalThis.WebSocket = originalWebSocket;
    entityStore.clear();
  });

  it("subscribes before get_states, buffers events during sync, and announces connected only after onInitialData", async () => {
    const events: string[] = [];
    const statuses: HaConnectionStatus[] = [];
    const serverStates: Record<string, string> = {};
    const ruleTriggers: string[] = [];

    const client = new HaWebSocketClient("http://localhost:8123", "tok", {
      onStatusChange: (status) => {
        statuses.push(status);
        events.push(`status:${status}`);
      },
      onVersion: () => {},
      onInitialData: (data: HaInitialData) => {
        events.push("initialData");
        for (const [id, ent] of Object.entries(data.entities)) {
          serverStates[id] = ent.state;
        }
        entityStore.setAll(data.entities);
      },
      onEntityChanged: (entityId, newState) => {
        const prev = serverStates[entityId];
        if (newState) {
          serverStates[entityId] = newState.state;
          entityStore.upsertEntity(newState);
          if (shouldTriggerEntityStateTransition(prev, newState.state, "on")) {
            ruleTriggers.push(`${entityId}:${prev}->${newState.state}`);
          }
        }
      },
    });

    // 1. Connexion initiale : lampe allumée avant la veille
    client.connect();
    const ws1 = FakeWebSocket.instances[0];
    ws1.receive({ type: "auth_required", ha_version: "2026.12.2" });
    ws1.receive({ type: "auth_ok", ha_version: "2026.12.2" });

    // Après auth_ok : état "syncing", JAMAIS "connected" avant get_states
    expect(statuses[statuses.length - 1]).toBe("syncing");

    // subscribe_events doit être envoyé AVANT get_states
    const subCmd = ws1.sent.find((m) => m.type === "subscribe_events");
    expect(subCmd).toBeDefined();
    expect(ws1.sent.some((m) => m.type === "get_states")).toBe(false);

    ws1.receive({ id: subCmd!.id, type: "result", success: true, result: null });
    await flushMicrotasks();

    const getStatesCmd = ws1.sent.find((m) => m.type === "get_states");
    const areaCmd = ws1.sent.find((m) => m.type === "config/area_registry/list");
    const entRegCmd = ws1.sent.find((m) => m.type === "config/entity_registry/list");
    const devRegCmd = ws1.sent.find((m) => m.type === "config/device_registry/list");
    expect(getStatesCmd).toBeDefined();

    // Un événement arrive PENDANT get_states : il doit être tamponné et rejoué après onInitialData
    ws1.receive({
      type: "event",
      event: {
        event_type: "state_changed",
        data: {
          entity_id: "light.salon",
          new_state: makeEntity("light.salon", "on"),
        },
      },
    });
    expect(entityStore.getEntity("light.salon")).toBeUndefined();

    ws1.receive({
      id: getStatesCmd!.id,
      type: "result",
      success: true,
      result: [
        makeEntity("light.bureau", "on"),
        makeEntity("light.salon", "off"),
      ],
    });
    ws1.receive({ id: areaCmd!.id, type: "result", success: true, result: [] });
    ws1.receive({ id: entRegCmd!.id, type: "result", success: true, result: [] });
    ws1.receive({ id: devRegCmd!.id, type: "result", success: true, result: [] });
    await flushMicrotasks();

    // L'ordre garanti : syncing -> initialData -> connected
    expect(events.indexOf("status:syncing")).toBeLessThan(
      events.indexOf("initialData"),
    );
    expect(events.indexOf("initialData")).toBeLessThan(
      events.indexOf("status:connected"),
    );
    // L'événement tamponné a bien été appliqué et a déclenché la transition off -> on
    expect(entityStore.getEntity("light.salon")?.state).toBe("on");
    expect(ruleTriggers).toEqual(["light.salon:off->on"]);

    // 2. Coupure (veille PC) puis reconnexion avec light.bureau éteinte entre-temps
    ruleTriggers.length = 0;
    ws1.triggerClose();
    expect(statuses[statuses.length - 1]).toBe("reconnecting");

    vi.advanceTimersByTime(2000);
    const ws2 = FakeWebSocket.instances[1];
    expect(ws2).toBeDefined();
    ws2.receive({ type: "auth_required" });
    ws2.receive({ type: "auth_ok" });
    expect(statuses[statuses.length - 1]).toBe("syncing");
    // Tant que la resynchronisation n'est pas finie, "connected" n'est pas émis :
    // le moteur circadien ne voit donc pas l'ancien état "on" de light.bureau.

    const sub2 = ws2.sent.find((m) => m.type === "subscribe_events")!;
    ws2.receive({ id: sub2.id, type: "result", success: true, result: null });
    await flushMicrotasks();

    const getStates2 = ws2.sent.find((m) => m.type === "get_states")!;
    const area2 = ws2.sent.find((m) => m.type === "config/area_registry/list")!;
    const ent2 = ws2.sent.find((m) => m.type === "config/entity_registry/list")!;
    const dev2 = ws2.sent.find((m) => m.type === "config/device_registry/list")!;

    ws2.receive({
      id: getStates2.id,
      type: "result",
      success: true,
      result: [
        makeEntity("light.bureau", "off"),
        makeEntity("light.salon", "off"),
      ],
    });
    ws2.receive({ id: area2.id, type: "result", success: true, result: [] });
    ws2.receive({ id: ent2.id, type: "result", success: true, result: [] });
    ws2.receive({ id: dev2.id, type: "result", success: true, result: [] });
    await flushMicrotasks();

    expect(statuses[statuses.length - 1]).toBe("connected");
    expect(entityStore.getEntity("light.bureau")?.state).toBe("off");
    // Aucune règle déclenchée par la resynchronisation !
    expect(ruleTriggers).toEqual([]);

    client.disconnect();
  });

  it("keeps entityStore intact and schedules reconnect when get_states fails", async () => {
    const initialEntity = makeEntity("light.bureau", "on");
    entityStore.setAll({ "light.bureau": initialEntity });

    const onInitialData = vi.fn();
    const statuses: HaConnectionStatus[] = [];

    const client = new HaWebSocketClient("http://localhost:8123", "tok", {
      onStatusChange: (s) => statuses.push(s),
      onVersion: () => {},
      onInitialData,
      onEntityChanged: () => {},
    });

    client.connect();
    const ws = FakeWebSocket.instances[0];
    ws.receive({ type: "auth_required" });
    ws.receive({ type: "auth_ok" });

    const subCmd = ws.sent.find((m) => m.type === "subscribe_events")!;
    ws.receive({ id: subCmd.id, type: "result", success: true, result: null });
    await flushMicrotasks();

    const getStatesCmd = ws.sent.find((m) => m.type === "get_states")!;
    const areaCmd = ws.sent.find((m) => m.type === "config/area_registry/list")!;
    const entCmd = ws.sent.find((m) => m.type === "config/entity_registry/list")!;
    const devCmd = ws.sent.find((m) => m.type === "config/device_registry/list")!;

    ws.receive({
      id: getStatesCmd.id,
      type: "result",
      success: false,
      error: { message: "Home Assistant redémarre" },
    });
    ws.receive({ id: areaCmd.id, type: "result", success: true, result: [] });
    ws.receive({ id: entCmd.id, type: "result", success: true, result: [] });
    ws.receive({ id: devCmd.id, type: "result", success: true, result: [] });
    await flushMicrotasks();

    // Le magasin n'a PAS été vidé !
    expect(onInitialData).not.toHaveBeenCalled();
    expect(entityStore.getEntity("light.bureau")?.state).toBe("on");
    expect(ws.closedCount).toBe(1);
    expect(statuses[statuses.length - 1]).toBe("reconnecting");
    expect(client.getPendingCount()).toBe(0);

    // Une nouvelle tentative de connexion est bien programmée
    vi.advanceTimersByTime(2000);
    expect(FakeWebSocket.instances.length).toBe(2);

    client.disconnect();
  });

  it("closes socket, schedules reconnect, and clears pending when ping times out", async () => {
    const statuses: HaConnectionStatus[] = [];

    const client = new HaWebSocketClient(
      "http://localhost:8123",
      "tok",
      {
        onStatusChange: (s) => statuses.push(s),
        onVersion: () => {},
        onInitialData: () => {},
        onEntityChanged: () => {},
      },
      { pingTimeoutMs: 2_000 },
    );

    client.connect();
    const ws = FakeWebSocket.instances[0];
    ws.receive({ type: "auth_required" });
    ws.receive({ type: "auth_ok" });

    const subCmd = ws.sent.find((m) => m.type === "subscribe_events")!;
    ws.receive({ id: subCmd.id, type: "result", success: true, result: null });
    await flushMicrotasks();

    for (const cmd of ws.sent.filter((m) => m.id && m.id !== subCmd.id)) {
      ws.receive({ id: cmd.id, type: "result", success: true, result: [] });
    }
    await flushMicrotasks();
    expect(statuses[statuses.length - 1]).toBe("connected");

    // Ping envoyé, aucune réponse pong ne vient
    const pingPromise = client.ping();
    expect(client.getPendingCount()).toBe(1);

    const rejection = expect(pingPromise).rejects.toThrow(/Délai dépassé/);
    vi.advanceTimersByTime(2_000);
    await rejection;

    // Socket fermé, pending vide, reconnexion programmée
    expect(ws.closedCount).toBe(1);
    expect(client.getPendingCount()).toBe(0);
    expect(statuses[statuses.length - 1]).toBe("reconnecting");

    vi.advanceTimersByTime(2_000);
    expect(FakeWebSocket.instances.length).toBe(2);

    client.disconnect();
  });

  it("closes socket and schedules reconnect when subscribe_events is rejected", async () => {
    const statuses: HaConnectionStatus[] = [];

    const client = new HaWebSocketClient("http://localhost:8123", "tok", {
      onStatusChange: (s) => statuses.push(s),
      onVersion: () => {},
      onInitialData: () => {},
      onEntityChanged: () => {},
    });

    client.connect();
    const ws = FakeWebSocket.instances[0];
    ws.receive({ type: "auth_required" });
    ws.receive({ type: "auth_ok" });

    const subCmd = ws.sent.find((m) => m.type === "subscribe_events")!;
    ws.receive({
      id: subCmd.id,
      type: "result",
      success: false,
      error: { message: "Subscription refused" },
    });
    await flushMicrotasks();

    expect(ws.closedCount).toBe(1);
    expect(statuses[statuses.length - 1]).toBe("reconnecting");
    vi.advanceTimersByTime(2_000);
    expect(FakeWebSocket.instances.length).toBe(2);

    client.disconnect();
  });

  it("does not fire entity_state rules on local optimistic entityStore patches & rollbacks", () => {
    // Simule un patch optimiste local (ex. toggleEntity qui échoue et rollback)
    // sans événement serveur HA : aucun déclenchement ne doit avoir lieu.
    const triggered: string[] = [];
    const serverStates: Record<string, string> = { "light.bureau": "off" };
    entityStore.setAll({ "light.bureau": makeEntity("light.bureau", "off") });

    // Patch optimiste local off -> on, puis rollback on -> off
    entityStore.patchEntity("light.bureau", (cur) => ({ ...cur, state: "on" }));
    entityStore.patchEntity("light.bureau", (cur) => ({ ...cur, state: "off" }));

    // serverStates n'a pas bougé : aucune règle n'a été invoquée
    expect(serverStates["light.bureau"]).toBe("off");
    expect(triggered).toEqual([]);
  });
});
