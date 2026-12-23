/** Asking where something is makes a map panel. */
import { describe, expect, it } from "vitest";
import { localProvider } from "./providers";

async function ask(prompt: string, fleetId: string) {
  const out = await localProvider.parse(prompt, { fleetId, range: "6h" });
  if (out?.kind !== "panel") throw new Error(`expected a panel, got ${out?.kind}`);
  return out.spec;
}

describe("map prompts", () => {
  it("maps vehicles by health", async () => {
    const spec = await ask("map of trucks", "freight-ind");
    expect(spec).toMatchObject({ viz: "map", query: { stream: "gps", field: "hdop" } });
    expect(spec.options.map?.colorBy).toBe("health");
  });

  it("colours by the reading asked for, choosing one the project sends", async () => {
    expect((await ask("truck speed on a map", "freight-ind")).query).toMatchObject({ stream: "haul_trip", field: "speed_kmph" });
    expect((await ask("battery charge on a map", "zypp-del")).query).toMatchObject({ stream: "battery", field: "soc_pct" });
  });

  it("answers where-are questions with a map", async () => {
    expect((await ask("where are my scooters", "zypp-del")).viz).toBe("map");
  });
});
