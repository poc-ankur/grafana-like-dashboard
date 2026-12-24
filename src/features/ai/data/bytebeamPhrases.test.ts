/**
 * The ask bar has to understand a Bytebeam engineer's phrasing, not just
 * catalog field names. These run the real local grammar end to end — phrase,
 * draft, validation — so a phrase can only pass by producing a panel the
 * catalog backs.
 */

import { describe, expect, it } from "vitest";
import { detectCohort, matchBytebeamPhrase } from "./bytebeamPhrases";
import { localProvider, recordedProvider } from "./providers";

const ctx = { fleetId: "zypp-del", range: "6h" as const };

async function ask(prompt: string) {
  const out = await localProvider.parse(prompt, ctx);
  if (!out || out.kind !== "panel") throw new Error(`expected a panel for "${prompt}", got ${out?.kind}`);
  return out;
}

describe("Bytebeam phrasing", () => {
  it("reads 'OTA rollout success for cohort B' as completed update_firmware, pinned to cohort B", async () => {
    const out = await ask("show OTA rollout success for cohort B");
    expect(out.spec.query).toMatchObject({ stream: "action_status", field: "completed", aggregation: "sum", cohort: "B" });
    expect(out.spec.title).toBe("Firmware updates completed · cohort B");
  });

  it("reads 'devices offline in the last hour' as the Device Pulse offline count over 1h", async () => {
    const out = await ask("devices offline in the last hour");
    expect(out.spec.query).toMatchObject({ stream: "connectivity", field: "devices_offline", aggregation: "sum" });
    expect(out.range).toBe("1h");
  });

  it("splits update_firmware failures by cohort when asked", async () => {
    const out = await ask("update_firmware failures by cohort");
    expect(out.spec.query).toMatchObject({ stream: "action_status", field: "failed", groupBy: "cohort" });
    expect(out.spec.query.cohort).toBeNull();
  });

  it("knows rollbacks, platform ingest and MQTT connections", async () => {
    expect((await ask("how many rollbacks in the OTA")).spec.query.field).toBe("rolled_back");
    expect((await ask("ingest rate by stream")).spec.query).toMatchObject({ stream: "platform_ingest", groupBy: "device" });
    expect((await ask("mqtt connections")).spec.query.stream).toBe("mqtt_broker");
  });

  it("knows the truck tenant's words", async () => {
    expect((await ask("trucks with low tyre pressure")).spec.query.stream).toBe("tpms");
    expect((await ask("reefer cargo temperature")).spec.query).toMatchObject({ stream: "reefer", field: "cargo_temp_c" });
    expect((await ask("low fuel")).spec.query).toMatchObject({ stream: "alerts", field: "low_fuel" });
  });

  it("turns 'how many … right now' into a single number", async () => {
    expect((await ask("how many devices offline right now")).spec.viz).toBe("stat");
  });

  it("leaves ordinary field requests to the ordinary grammar", () => {
    expect(matchBytebeamPhrase("pack voltage")).toBeNull();
  });

  it("only accepts cohorts that exist", () => {
    expect(detectCohort("cohort c")).toBe("C");
    expect(detectCohort("cohort z")).toBeNull();
    expect(detectCohort("the whole fleet")).toBeNull();
  });

  it("does not let a broad recorded fixture swallow a specific phrase", async () => {
    // "temperature" alone is a recorded clarification across five streams;
    // "reefer cargo temperature" names exactly one of them.
    expect(await recordedProvider.parse("reefer cargo temperature", ctx)).toBeNull();
    expect((await recordedProvider.parse("temperature", ctx))?.kind).toBe("clarify");
  });
});

describe("ranking within the scoped project", () => {
  it("reads 'pack voltage' as the scooter BMS on a scooter project — the trucks' and racks' voltages are not in play", async () => {
    // Regression: once the catalog gained a traction-pack voltage and a rack
    // voltage, this asked "which one?" on a project that only has one.
    const out = await localProvider.parse("pack voltage for the last 6 hours", { fleetId: "zypp-del", range: "6h" });
    expect(out?.kind).toBe("panel");
    if (out?.kind === "panel") expect(out.spec.query).toMatchObject({ stream: "battery", field: "pack_voltage_v" });
  });

  it("reads the same words as the traction pack on the truck project", async () => {
    const out = await localProvider.parse("pack voltage", { fleetId: "haul-trk", range: "6h" });
    expect(out?.kind).toBe("panel");
    if (out?.kind === "panel") expect(out.spec.query).toMatchObject({ stream: "ev_powertrain", field: "pack_voltage_v" });
  });

  it("only ranks fields the project sends", async () => {
    const { entriesForProject } = await import("./providers");
    const scooter = entriesForProject("zypp-del").map((e) => e.stream);
    expect(scooter).toContain("battery");
    expect(scooter).not.toContain("tpms");
    expect(scooter).not.toContain("platform_ingest");
    expect(entriesForProject("no-such-project").length).toBeGreaterThan(scooter.length);
  });
});
