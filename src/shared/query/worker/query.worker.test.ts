/**
 * The query Worker's request handling.
 *
 * Most cases run against the real seeded catalog — the worker's job is to
 * honestly summarize whatever devices actually match a request, so the real,
 * messy device mix is a better oracle than a hand-picked one. A handful of
 * cases (marked below) mock `selectDevices` to pin an exact, otherwise-rare
 * population — e.g. a group that is *entirely* dead — that the random catalog
 * does not reliably produce.
 */

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { selectDevices, type Device } from "../../catalog/fleet";
import { getField } from "../../catalog/streams";
import { handle } from "./query.worker";

vi.mock("../../catalog/fleet", async (importOriginal) => {
  const actual = await importOriginal<typeof import("../../catalog/fleet")>();
  return { ...actual, selectDevices: vi.fn(actual.selectDevices) };
});

const NOW = 1_700_000_000_000;

// handle() reads Date.now() internally rather than taking "now" as a
// parameter, so the clock is frozen to NOW for every test in this file —
// otherwise a device's silentForSec (a duration relative to the real clock)
// and a request window built from the fixed NOW above would be comparing two
// unrelated points in time.
beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(NOW);
});

afterEach(() => {
  vi.useRealTimers();
});

function fakeDevice(overrides: Partial<Device>): Device {
  return {
    id: "FAKE-0001",
    fleetId: "zypp-del",
    region: "Delhi NCR",
    model: "EV-2W-A1",
    firmware: "2.5.0",
    health: "dead",
    silentForSec: 0,
    ...overrides,
  };
}

describe("text fields are refused, never faked as numbers", () => {
  it("rejects a text-kind field (logs.message)", () => {
    const res = handle(
      { stream: "logs", fields: ["message"], fleetId: "zypp-del", from: NOW - 3_600_000, to: NOW },
      null,
    );
    expect(res.status).toBe("error");
    if (res.status === "error") {
      expect(res.error.code).toBe("bad-request");
      expect(res.error.message).toMatch(/text field/i);
    }
  });

  it("rejects logs.code the same way", () => {
    const res = handle(
      { stream: "logs", fields: ["code"], fleetId: "zypp-del", from: NOW - 3_600_000, to: NOW },
      null,
    );
    expect(res.status).toBe("error");
  });

  it("still accepts a numeric field on the same stream request shape", () => {
    // Guards against a change that accidentally rejects every field, not just
    // text ones.
    const res = handle(
      { stream: "battery", fields: ["cell_temp_max_c"], fleetId: "zypp-del", from: NOW - 3_600_000, to: NOW },
      null,
    );
    expect(res.status).toBe("ok");
  });
});

describe("enum fields never produce a fractional, never-reported state", () => {
  it("fleet-wide, no groupBy (the seeded 'Vehicle mode' panel's own shape)", () => {
    const field = getField("vehicle", "mode")!;
    const res = handle(
      {
        stream: "vehicle",
        fields: ["mode"],
        fleetId: "zypp-del",
        aggregation: "last",
        from: NOW - 3_600_000,
        to: NOW,
      },
      null,
    );
    expect(res.status).toBe("ok");
    if (res.status !== "ok") return;
    expect(res.series.length).toBeGreaterThan(0);
    for (const s of res.series) {
      expect(s.points.length).toBeGreaterThan(0);
      for (const [, value] of s.points) {
        expect(Number.isInteger(value)).toBe(true);
        expect(value).toBeGreaterThanOrEqual(0);
        expect(value).toBeLessThan(field.values!.length);
      }
    }
  });

  it("grouped by device still reports each device's own real state", () => {
    const field = getField("vehicle", "mode")!;
    const res = handle(
      {
        stream: "vehicle",
        fields: ["mode"],
        fleetId: "zypp-del",
        groupBy: "device",
        seriesLimit: 10,
        from: NOW - 3_600_000,
        to: NOW,
      },
      null,
    );
    expect(res.status).toBe("ok");
    if (res.status !== "ok") return;
    for (const s of res.series) {
      expect(s.deviceCount).toBe(1);
      for (const [, value] of s.points) {
        expect(Number.isInteger(value)).toBe(true);
        expect(value).toBeGreaterThanOrEqual(0);
        expect(value).toBeLessThan(field.values!.length);
      }
    }
  });
});

describe("snapshot staleness reflects the whole fleet, not just the rows shown", () => {
  it("staleCount and totalCount describe the same population regardless of seriesLimit", () => {
    const base = {
      mode: "snapshot" as const,
      stream: "battery",
      fields: ["cell_temp_max_c"],
      fleetId: "zypp-del",
      from: NOW - 3_600_000,
      to: NOW,
    };
    const capped = handle({ ...base, seriesLimit: 6 }, null);
    const full = handle({ ...base, seriesLimit: 1200 }, null);
    expect(capped.status).toBe("ok");
    expect(full.status).toBe("ok");
    if (capped.status !== "ok" || full.status !== "ok") return;

    expect(capped.freshness.totalCount).toBe(1200);
    expect(full.freshness.totalCount).toBe(1200);
    // The whole point: a 6-row table must report the same stale count as a
    // 1,200-row one — staleness is counted once, up front, over every
    // matching device, never over however many rows get rendered.
    expect(capped.freshness.staleCount).toBe(full.freshness.staleCount);
    expect(capped.freshness.staleCount).toBeGreaterThan(0);

    expect(capped.rows.length).toBe(6);
    expect(full.rows.length).toBe(1200);
  });

  it("a device whose last reading predates the window still appears, flagged stale, not dropped", () => {
    vi.mocked(selectDevices).mockReturnValueOnce([
      fakeDevice({ id: "LIVE-1", health: "live", silentForSec: 5 }),
      fakeDevice({ id: "DEAD-1", health: "dead", silentForSec: 8 * 3600 }), // 8h silent
    ]);

    const res = handle(
      {
        mode: "snapshot",
        stream: "battery",
        fields: ["cell_temp_max_c"],
        fleetId: "zypp-del",
        from: NOW - 15 * 60_000, // 15 minutes — well inside the dead device's silence
        to: NOW,
      },
      null,
    );

    expect(res.status).toBe("ok");
    if (res.status !== "ok") return;
    expect(res.rows).toHaveLength(2);
    const dead = res.rows.find((r) => r.deviceId === "DEAD-1");
    expect(dead).toBeDefined();
    expect(dead!.stale).toBe(true);
    expect(dead!.lastAt).toBeLessThan(NOW - 15 * 60_000);
    expect(res.freshness.staleCount).toBe(1);
    expect(res.freshness.totalCount).toBe(2);
  });
});

describe("fleet-scope grouped series", () => {
  it("staleCount and totalCount describe the same population regardless of seriesLimit", () => {
    const base = {
      stream: "battery",
      fields: ["cell_temp_max_c"],
      fleetId: "zypp-del",
      groupBy: "device" as const,
      from: NOW - 3_600_000,
      to: NOW,
    };
    const capped = handle({ ...base, seriesLimit: 6 }, null);
    const full = handle({ ...base, seriesLimit: 1200 }, null);
    expect(capped.status).toBe("ok");
    expect(full.status).toBe("ok");
    if (capped.status !== "ok" || full.status !== "ok") return;

    expect(capped.freshness.totalCount).toBe(1200);
    expect(full.freshness.totalCount).toBe(1200);
    expect(capped.freshness.staleCount).toBe(full.freshness.staleCount);
    expect(capped.freshness.staleCount).toBeGreaterThan(0);
  });

  it("a group reads stale only once every one of its members is", () => {
    // Two devices sharing the one ungrouped ("all") bucket, both gone quiet
    // 5 minutes ago — past cadenceSec*3 (30s) but well inside the 1h window,
    // so the group still has real points and isn't just dropped (that's the
    // "entirely silent" case below).
    vi.mocked(selectDevices).mockReturnValueOnce([
      fakeDevice({ id: "A", health: "stale", silentForSec: 300 }),
      fakeDevice({ id: "B", health: "stale", silentForSec: 300 }),
    ]);

    const res = handle(
      { stream: "battery", fields: ["cell_temp_max_c"], fleetId: "zypp-del", from: NOW - 3_600_000, to: NOW },
      null,
    );

    expect(res.status).toBe("ok");
    if (res.status !== "ok") return;
    expect(res.series).toHaveLength(1);
    expect(res.series[0]!.staleCount).toBe(2);
    expect(res.series[0]!.deviceCount).toBe(2);
    // The bug this guards: this used to be hard-coded `false`, so a fully
    // silent group was drawn exactly like a live one.
    expect(res.series[0]!.stale).toBe(true);
  });

  it("a group with live members alongside the stale one stays live", () => {
    vi.mocked(selectDevices).mockReturnValueOnce([
      fakeDevice({ id: "LIVE", health: "live", silentForSec: 5 }),
      fakeDevice({ id: "STALE", health: "stale", silentForSec: 300 }),
    ]);

    const res = handle(
      { stream: "battery", fields: ["cell_temp_max_c"], fleetId: "zypp-del", from: NOW - 3_600_000, to: NOW },
      null,
    );
    expect(res.status).toBe("ok");
    if (res.status !== "ok") return;
    expect(res.series[0]!.staleCount).toBe(1);
    expect(res.series[0]!.deviceCount).toBe(2);
    expect(res.series[0]!.stale).toBe(false);
  });

  it("a group that is silent for the entire window is dropped from the chart but still counted stale", () => {
    vi.mocked(selectDevices).mockReturnValueOnce([
      fakeDevice({ id: "LIVE", health: "live", silentForSec: 5, region: "R1" }),
      fakeDevice({ id: "DEAD", health: "dead", silentForSec: 100_000, region: "R2" }), // ~27.8h, longer than the window
    ]);

    const res = handle(
      {
        stream: "battery",
        fields: ["cell_temp_max_c"],
        fleetId: "zypp-del",
        groupBy: "region",
        from: NOW - 3_600_000,
        to: NOW,
      },
      null,
    );

    expect(res.status).toBe("ok");
    if (res.status !== "ok") return;
    // Only the live region's group has any points to draw.
    expect(res.series).toHaveLength(1);
    expect(res.series[0]!.key).toBe("R1");
    // But the dead region's device must not vanish from the fleet-wide count.
    expect(res.freshness.staleCount).toBe(1);
    expect(res.freshness.totalCount).toBe(2);
  });
});

describe("device-scope empty reason", () => {
  it("a device that reported hours ago, outside a narrow window, is 'no-data-in-range' not 'never-reported'", () => {
    vi.mocked(selectDevices).mockReturnValueOnce([fakeDevice({ id: "DEAD-1", health: "dead", silentForSec: 8 * 3600 })]);

    const res = handle(
      {
        stream: "battery",
        fields: ["cell_temp_max_c"],
        fleetId: "zypp-del",
        deviceId: "DEAD-1",
        from: NOW - 15 * 60_000,
        to: NOW,
      },
      null,
    );

    expect(res.status).toBe("empty");
    if (res.status === "empty") {
      expect(res.reason).toBe("no-data-in-range");
    }
  });
});

describe("unknown stream/field (a persisted panel whose catalog entry disappeared)", () => {
  it("refuses an unknown stream", () => {
    const res = handle({ stream: "nope", fields: ["x"], fleetId: "zypp-del", from: NOW - 3_600_000, to: NOW }, null);
    expect(res.status).toBe("error");
    if (res.status === "error") expect(res.error.code).toBe("bad-request");
  });

  it("refuses an unknown field on a real stream", () => {
    const res = handle(
      { stream: "battery", fields: ["ghost_field"], fleetId: "zypp-del", from: NOW - 3_600_000, to: NOW },
      null,
    );
    expect(res.status).toBe("error");
    if (res.status === "error") expect(res.error.code).toBe("bad-request");
  });
});

describe("existing behaviour this file does not change", () => {
  it("an unknown region still reports no-devices", () => {
    const res = handle(
      { stream: "battery", fields: ["cell_temp_max_c"], fleetId: "zypp-del", region: "Nowhere", from: NOW - 3_600_000, to: NOW },
      null,
    );
    expect(res.status).toBe("empty");
    if (res.status === "empty") expect(res.reason).toBe("no-devices");
  });
});

describe("extra fields — bubbleScatter, radar, geoScatter (ADR 0002)", () => {
  it("adds extraValues in request.fields order, one entry per field past the first", () => {
    const res = handle(
      {
        mode: "snapshot",
        stream: "battery",
        fields: ["soc_pct", "pack_voltage_v", "cell_temp_max_c"],
        fleetId: "zypp-del",
        from: NOW - 3_600_000,
        to: NOW,
      },
      null,
    );
    expect(res.status).toBe("ok");
    if (res.status === "ok") {
      expect(res.rows.length).toBeGreaterThan(0);
      for (const row of res.rows) {
        expect(row.extraValues).toHaveLength(2);
        expect(typeof row.extraValues![0]).toBe("number");
        expect(typeof row.extraValues![1]).toBe("number");
      }
    }
  });

  it("leaves extraValues undefined when only one field is requested", () => {
    const res = handle(
      { mode: "snapshot", stream: "battery", fields: ["soc_pct"], fleetId: "zypp-del", from: NOW - 3_600_000, to: NOW },
      null,
    );
    expect(res.status).toBe("ok");
    if (res.status === "ok") {
      for (const row of res.rows) expect(row.extraValues).toBeUndefined();
    }
  });

  it("refuses an unknown extra field the same way it refuses an unknown primary one", () => {
    const res = handle(
      { mode: "snapshot", stream: "battery", fields: ["soc_pct", "ghost_field"], fleetId: "zypp-del", from: NOW - 3_600_000, to: NOW },
      null,
    );
    expect(res.status).toBe("error");
    if (res.status === "error") {
      expect(res.error.code).toBe("bad-request");
      expect(res.error.message).toMatch(/ghost_field/);
    }
  });

  it("refuses a text-kind extra field, never faking it as a number", () => {
    const res = handle(
      { mode: "snapshot", stream: "logs", fields: ["level", "message"], fleetId: "zypp-del", from: NOW - 3_600_000, to: NOW },
      null,
    );
    expect(res.status).toBe("error");
    if (res.status === "error") expect(res.error.message).toMatch(/text field/i);
  });
});
