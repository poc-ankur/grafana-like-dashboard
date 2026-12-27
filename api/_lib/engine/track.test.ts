/** The map's track query: positions over time, silent devices, and refusals. */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { devicesIn } from "../../../src/shared/catalog/fleet";
import type { QueryRequest } from "../../../src/shared/query/types";
import { handle } from "./query";
import { MAX_TRACK_STEPS } from "./track";

const NOW = Date.UTC(2026, 0, 15, 8);
const HOUR = 3_600_000;

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(NOW);
});
afterEach(() => {
  vi.useRealTimers();
});

const request = (extra: Partial<QueryRequest> = {}): QueryRequest => ({
  mode: "track",
  stream: "haul_trip",
  fields: ["speed_kmph"],
  fleetId: "freight-ind",
  from: NOW - 6 * HOUR,
  to: NOW,
  maxPoints: 120,
  ...extra,
});

function track(extra: Partial<QueryRequest> = {}) {
  const out = handle(request(extra), null);
  if (out.status !== "ok" || !out.track) throw new Error(`expected a track, got ${out.status}`);
  return { ...out, track: out.track };
}

describe("track query", () => {
  it("returns one position per device per step", () => {
    const { track: t } = track();
    expect(t.devices).toHaveLength(300);
    expect(t.times).toHaveLength(120);
    expect(t.lat).toHaveLength(300 * 120);
    expect(t.times[0]).toBe(NOW - 6 * HOUR);
    expect(t.times.at(-1)).toBe(NOW);
  });

  it("answers the latest view with a single step", () => {
    expect(track({ maxPoints: 1 }).track.times).toEqual([NOW]);
  });

  it("caps the number of steps", () => {
    const id = devicesIn("freight-ind")[0]!.id;
    expect(track({ deviceId: id, from: NOW - 168 * HOUR, maxPoints: 5000 }).track.times).toHaveLength(MAX_TRACK_STEPS);
  });

  it("gives a silent device its last position and no value", () => {
    const { track: t, freshness } = track({ maxPoints: 1 });
    const silent = t.devices.findIndex((_, i) => t.reporting[i] === 0);
    expect(silent).toBeGreaterThanOrEqual(0);
    expect(t.value[silent]).toBeNaN();
    expect(t.lat[silent]).toBeGreaterThan(6);
    expect(t.devices[silent]!.lastAt).toBeLessThan(NOW - 90_000);
    expect(freshness.staleCount).toBe(t.reporting.filter((r) => r === 0).length);
  });

  it("judges reporting at the time shown, so a truck silent now was reporting earlier", () => {
    const stale = devicesIn("freight-ind").find((d) => d.health === "stale")!;
    const { track: t } = track({ deviceId: stale.id });
    expect(t.reporting.at(-1)).toBe(0);
    expect(t.reporting[0]).toBe(1);
  });

  it("marks a device that never sends the colour reading, without hiding it", () => {
    const { track: t } = track({ stream: "ev_powertrain", fields: ["pack_soc_pct"], maxPoints: 1 });
    const diesel = t.devices.findIndex((d) => !d.sendsValue);
    expect(diesel).toBeGreaterThanOrEqual(0);
    expect(t.value[diesel]).toBeNaN();
    expect(t.devices).toHaveLength(300);
  });

  it("carries a second reading for marker size", () => {
    const out = track({ maxPoints: 1, size: { stream: "haul_trip", field: "idle_min" } });
    expect(out.track.size).not.toBeNull();
    expect(track({ maxPoints: 1 }).track.size).toBeNull();
  });

  it("says GPS was never reported for a project without it", () => {
    expect(handle(request({ fleetId: "bess-grid" }), null)).toMatchObject({ status: "empty", reason: "never-reported" });
  });

  it("refuses unknown and text readings", () => {
    expect(handle(request({ fields: ["nope"] }), null).status).toBe("error");
    expect(handle(request({ stream: "logs", fields: ["message"] }), null).status).toBe("error");
    expect(handle(request({ size: { stream: "nope", field: "x" } }), null).status).toBe("error");
  });

  it("finds no devices for a region that does not exist", () => {
    expect(handle(request({ region: "Atlantis" }), null)).toMatchObject({ status: "empty", reason: "no-devices" });
  });
});
