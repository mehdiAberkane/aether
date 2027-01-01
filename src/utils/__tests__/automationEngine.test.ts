import { describe, expect, it } from "vitest";
import type { HaEntity } from "../../types/ha";
import {
  captureSceneActionsFromEntities,
  evaluateAutomationConditions,
  shouldTriggerEntityStateTransition,
} from "../automationEngine";

const mockEntities: Record<string, HaEntity> = {
  "light.bureau": {
    entity_id: "light.bureau",
    state: "on",
    attributes: {
      friendly_name: "Bureau",
      brightness: 180,
      rgb_color: [255, 100, 50],
    },
    last_changed: "",
    last_updated: "",
  },
  "switch.prise": {
    entity_id: "switch.prise",
    state: "off",
    attributes: { friendly_name: "Prise" },
    last_changed: "",
    last_updated: "",
  },
};

describe("automationEngine", () => {
  it("évalue les plages horaires normales et à cheval sur minuit", () => {
    const at21h = new Date(2026, 11, 3, 21, 0);
    const at01h = new Date(2026, 11, 3, 1, 0);
    const at14h = new Date(2026, 11, 3, 14, 0);

    expect(
      evaluateAutomationConditions(
        [{ kind: "time_range", after: "18:00", before: "23:00" }],
        mockEntities,
        at21h,
      ),
    ).toBe(true);

    expect(
      evaluateAutomationConditions(
        [{ kind: "time_range", after: "22:00", before: "07:00" }],
        mockEntities,
        at01h,
      ),
    ).toBe(true);

    expect(
      evaluateAutomationConditions(
        [{ kind: "time_range", after: "22:00", before: "07:00" }],
        mockEntities,
        at14h,
      ),
    ).toBe(false);
  });

  it("évalue les conditions sur état d'entité", () => {
    expect(
      evaluateAutomationConditions(
        [{ kind: "entity_state", entityId: "light.bureau", state: "on" }],
        mockEntities,
      ),
    ).toBe(true);

    expect(
      evaluateAutomationConditions(
        [{ kind: "entity_state", entityId: "switch.prise", state: "on" }],
        mockEntities,
      ),
    ).toBe(false);
  });

  it("capture fidèlement l'état actuel des appareils en SceneAction[]", () => {
    const actions = captureSceneActionsFromEntities(
      ["light.bureau", "switch.prise"],
      mockEntities,
    );
    expect(actions).toEqual([
      {
        entityId: "light.bureau",
        state: "on",
        brightness: 180,
        rgbColor: [255, 100, 50],
      },
      {
        entityId: "switch.prise",
        state: "off",
      },
    ]);
  });

  it("écarte les transitions depuis/vers unavailable ou unknown et les resynchronisations (AET-62)", () => {
    expect(shouldTriggerEntityStateTransition("unavailable", "on", "on")).toBe(
      false,
    );
    expect(shouldTriggerEntityStateTransition("unknown", "on", "on")).toBe(
      false,
    );
    expect(shouldTriggerEntityStateTransition("on", "unavailable", "")).toBe(
      false,
    );
    expect(shouldTriggerEntityStateTransition("on", "unknown", "")).toBe(false);
    expect(shouldTriggerEntityStateTransition(undefined, "on", "on")).toBe(
      false,
    );
    expect(shouldTriggerEntityStateTransition("on", "on", "on")).toBe(false);
    expect(shouldTriggerEntityStateTransition("off", "on", "off")).toBe(false);
    expect(shouldTriggerEntityStateTransition("off", "on", "on")).toBe(true);
    expect(shouldTriggerEntityStateTransition("off", "on", null)).toBe(true);
  });
});
