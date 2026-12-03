import { act, cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { HaEntity } from "../../types/ha";
import {
  createEntityStore,
  entityStore,
  useEntitiesSubset,
  useEntity,
} from "../entityStore";

afterEach(() => {
  cleanup();
  entityStore.clear();
});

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

    store.removeEntity("sensor.temp");
    expect(store.getEntity("sensor.temp")).toBeUndefined();
    expect(tempListener).toHaveBeenCalledTimes(2);

    store.clear();
    expect(Object.keys(store.getSnapshot())).toHaveLength(0);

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

  it("re-renders React hooks only for subscribed entityIds", () => {
    entityStore.setAll({
      "light.desk": makeEntity("light.desk", "off"),
      "light.other": makeEntity("light.other", "off"),
    });

    function Probe() {
      const desk = useEntity("light.desk");
      const subset = useEntitiesSubset(["light.desk"]);
      return (
        <div>
          <span data-testid="desk-state">{desk?.state ?? "none"}</span>
          <span data-testid="subset-state">{subset[0]?.entity?.state ?? "none"}</span>
        </div>
      );
    }

    render(<Probe />);
    expect(screen.getByTestId("desk-state").textContent).toBe("off");

    act(() => {
      entityStore.patchEntity("light.desk", (cur) => ({ ...cur, state: "on" }));
    });
    expect(screen.getByTestId("desk-state").textContent).toBe("on");
    expect(screen.getByTestId("subset-state").textContent).toBe("on");
  });
});
