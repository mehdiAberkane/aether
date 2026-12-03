import { describe, expect, it } from "vitest";
import {
  buildConfigSummary,
  parseAndValidateWebPortableConfig,
} from "../configService";

const VALID_CONFIG_JSON = JSON.stringify({
  schemaVersion: 1,
  homeAssistantUrl: "http://localhost:8123",
  favorites: ["light.desk"],
  hiddenEntities: ["sun.sun"],
  groups: [],
  scenes: [],
  automations: [],
  shortcuts: [],
});

describe("configService web fallback helpers", () => {
  it("parses valid portable config JSON and computes summary", () => {
    const parsed = parseAndValidateWebPortableConfig(VALID_CONFIG_JSON);
    const summary = buildConfigSummary(parsed);

    expect(parsed.schemaVersion).toBe(1);
    expect(parsed.favorites).toEqual(["light.desk"]);
    expect(parsed.hiddenEntities).toEqual(["sun.sun"]);
    expect(summary.favoritesCount).toBe(1);
    expect(summary.groupsCount).toBe(0);
  });

  it("rejects forbidden secret fields and unsupported schema versions", () => {
    expect(() =>
      parseAndValidateWebPortableConfig(
        JSON.stringify({
          schemaVersion: 1,
          homeAssistantUrl: "http://localhost:8123",
          homeAssistantToken: "secret-should-fail",
          favorites: [],
          groups: [],
          scenes: [],
          automations: [],
          shortcuts: [],
        }),
      ),
    ).toThrow(/secret/i);

    expect(() =>
      parseAndValidateWebPortableConfig(
        JSON.stringify({
          schemaVersion: 2,
          homeAssistantUrl: "http://localhost:8123",
          favorites: [],
          groups: [],
          scenes: [],
          automations: [],
          shortcuts: [],
        }),
      ),
    ).toThrow(/schéma/i);
  });
});
