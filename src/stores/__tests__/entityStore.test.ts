import { describe, expect, it, vi } from "vitest";
import type { HaEntity } from "../../types/ha";
import { createEntityStore } from "../entityStore";

function makeEntity(entityId: string, state: string): HaEntity {
  return {
    entity_id: entityId,
    state,
    attributes: { friendly_name: entityId },
    last_changed: "2026-12-03T12:00:00Z",
    last_updated: "2026-12-03T12:00:00Z",
  };
}

describe("entityStore", () => {
  it("notifies only listeners subscribed to the updated entityId", () => {
    const store = createEntityStore({
      "light.desk": makeEntity("light.desk", "off"),
      "sensor.temp": makeEntity("sensor.temp", "21.0"),
    });

    const deskListener = vi.fn();
    const tempListener = vi.fn();
    const globalListener = vi.fn();

    const unsubDesk = store.subscribeEntity("light.desk", deskListener);
    const unsubTemp = store.subscribeEntity("sensor.temp", tempListener);
    const unsubGlobal = store.subscribeAll(globalListener);

    store.upsertEntity(makeEntity("sensor.temp", "21.5"));

    expect(deskListener).not.toHaveBeenCalled();
    expect(tempListener).toHaveBeenCalledTimes(1);
    expect(globalListener).toHaveBeenCalledTimes(1);
    expect(store.getEntity("sensor.temp")?.state).toBe("21.5");

    unsubDesk();
    unsubTemp();
    unsubGlobal();
  });

  it("batches group patches and notifies only affected entities", () => {
    const store = createEntityStore({
      "light.a": makeEntity("light.a", "off"),
      "light.b": makeEntity("light.b", "off"),
      "light.c": makeEntity("light.c", "off"),
    });

    const aListener = vi.fn();
    const cListener = vi.fn();
    const globalListener = vi.fn();

    store.subscribeEntity("light.a", aListener);
    store.subscribeEntity("light.c", cListener);
    store.subscribeAll(globalListener);

    store.patchEntities(["light.a", "light.b"], (cur) => ({
      ...cur,
      state: "on",
    }));

    expect(aListener).toHaveBeenCalledTimes(1);
    expect(cListener).not.toHaveBeenCalled();
    expect(globalListener).toHaveBeenCalledTimes(1);
    expect(store.getEntity("light.a")?.state).toBe("on");
    expect(store.getEntity("light.b")?.state).toBe("on");
    expect(store.getEntity("light.c")?.state).toBe("off");
  });
});
