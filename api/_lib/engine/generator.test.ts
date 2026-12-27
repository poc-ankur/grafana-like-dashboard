import { describe, expect, it } from "vitest";
import { DEVICES, devicesIn, selectDevices } from "../../../src/shared/catalog/fleet";
import { getField, getStream } from "../../../src/shared/catalog/streams";
import { aggregateSeries, deviceSeries, lastSeenAt, sampleEnum, sampleField } from "./generator";

const device = DEVICES.find((d) => d.health === "live")!;
const dead = DEVICES.find((d) => d.health === "dead")!;
const field = getField("battery", "cell_temp_max_c")!;
const NOW = 1_700_000_000_000;

describe("determinism", () => {
  it("returns the same value for the same inputs", () => {
    const a = sampleField(device, "battery", field, NOW, NOW);
    const b = sampleField(device, "battery", field, NOW, NOW);
    expect(a).toBe(b);
  });

  it("returns different values for different devices", () => {
    const other = DEVICES.find((d) => d.id !== device.id && d.health === "live")!;
    expect(sampleField(device, "battery", field, NOW, NOW)).not.toBe(
      sampleField(other, "battery", field, NOW, NOW),
    );
  });

  it("stays inside the field's declared range", () => {
    for (let i = 0; i < 400; i++) {
      const value = sampleField(device, "battery", field, NOW - i * 60_000, NOW);
      expect(value).toBeGreaterThanOrEqual(field.min!);
      expect(value).toBeLessThanOrEqual(field.max!);
    }
  });
});

describe("silence", () => {
  it("stops producing points after a device's last reading", () => {
    // A 24h window, comfortably longer than the longest a "dead" device can be
    // silent (~12h, see fleet.ts's silenceFor) — a shorter window risks every
    // point already being excluded, which would pass this test vacuously no
    // matter what deviceSeries actually did.
    const series = deviceSeries(dead, "battery", "cell_temp_max_c", NOW - 24 * 3_600_000, NOW, NOW);
    const cutoff = lastSeenAt(dead, NOW);
    expect(series).not.toBeNull();
    expect(series!.points.length).toBeGreaterThan(0);
    for (const [t] of series!.points) expect(t).toBeLessThanOrEqual(cutoff);
  });

  it("counts silent devices rather than averaging over them", () => {
    const devices = devicesIn("pilot-pnq");
    const stream = getStream("battery")!;
    const field = getField("battery", "cell_temp_max_c")!;
    const from = NOW - 3_600_000;
    const to = NOW;
    const out = aggregateSeries(devices, "battery", "cell_temp_max_c", from, to, NOW, "avg", 30);
    expect(out).not.toBeNull();
    expect(out!.points.length).toBeGreaterThan(0);

    // Recompute, independently of aggregateSeries's own bookkeeping, what
    // "average over only the devices still reporting at this bucket" should
    // be — a devices-still-reporting filter, not aggregateSeries's internal
    // sum/count. A bug that let a silent device's value leak into the sum
    // would move this value measurably; this would not catch it.
    for (const [t, value] of out!.points) {
      const reporting = devices.filter((d) => t <= lastSeenAt(d, NOW));
      expect(reporting.length).toBeGreaterThan(0);
      const expectedAvg = reporting.reduce((sum, d) => sum + sampleField(d, "battery", field, t, NOW), 0) / reporting.length;
      expect(value).toBeCloseTo(expectedAvg, 6);
    }

    const expectedStaleCount = devices.filter((d) => lastSeenAt(d, NOW) < to - stream.cadenceSec * 3000).length;
    expect(out!.staleCount).toBe(expectedStaleCount);
    expect(expectedStaleCount).toBeGreaterThan(0);
    expect(expectedStaleCount).toBeLessThan(devices.length);
  });
});

describe("enum aggregation", () => {
  it("reports the plurality state across devices, never a fractional average of indices", () => {
    const devices = devicesIn("zypp-del").slice(0, 40);
    const field = getField("vehicle", "mode")!;
    const from = NOW - 600_000;
    const to = NOW;
    const out = aggregateSeries(devices, "vehicle", "mode", from, to, NOW, "avg", 2);
    expect(out).not.toBeNull();
    expect(out!.points.length).toBeGreaterThan(0);

    for (const [t, value] of out!.points) {
      expect(Number.isInteger(value)).toBe(true);
      expect(value).toBeGreaterThanOrEqual(0);
      expect(value).toBeLessThan(field.values!.length);

      // Independently tally the plurality state the same way a human would —
      // the implementation's answer must be one of the states that actually
      // won the most votes among devices still reporting at this bucket.
      const tally = new Map<number, number>();
      for (const d of devices) {
        if (t > lastSeenAt(d, NOW)) continue;
        const v = sampleEnum(d, "vehicle", field, t);
        tally.set(v, (tally.get(v) ?? 0) + 1);
      }
      const maxVotes = Math.max(...tally.values());
      const winners = [...tally.entries()].filter(([, c]) => c === maxVotes).map(([v]) => v);
      expect(winners).toContain(value);
    }
  });

  it("every bucket's value is a real state, never an average no device reported", () => {
    // Guards specifically against the historical bug: summing/averaging enum
    // indices across devices (e.g. 1.49, landing between "charge" and "idle")
    // produced a state nobody in the group actually reported.
    const devices = devicesIn("zypp-del").slice(0, 100);
    const out = aggregateSeries(devices, "vehicle", "mode", NOW - 3_600_000, NOW, NOW, "last", 10)!;
    expect(out.points.length).toBeGreaterThan(0);
    for (const [, value] of out.points) {
      expect(Number.isInteger(value)).toBe(true);
    }
  });
});

describe("aggregation", () => {
  it("max is never below avg over the same devices", () => {
    const devices = devicesIn("lectrix-blr").slice(0, 60);
    const args = [devices, "battery", "cell_temp_max_c", NOW - 3_600_000, NOW, NOW] as const;
    const avg = aggregateSeries(...args, "avg", 20)!;
    const max = aggregateSeries(...args, "max", 20)!;
    for (let i = 0; i < Math.min(avg.points.length, max.points.length); i++) {
      expect(max.points[i]![1]).toBeGreaterThanOrEqual(avg.points[i]![1] - 1e-9);
    }
  });

  it("count never exceeds the device count", () => {
    const devices = devicesIn("pilot-pnq");
    const out = aggregateSeries(devices, "battery", "soc_pct", NOW - 3_600_000, NOW, NOW, "count", 20)!;
    for (const [, v] of out.points) expect(v).toBeLessThanOrEqual(devices.length);
  });
});

describe("device selection", () => {
  it("narrows by fleet", () => {
    expect(selectDevices({ fleetId: "pilot-pnq" }).length).toBe(40);
  });

  it("returns nothing for an unknown device", () => {
    expect(selectDevices({ deviceId: "NOPE-0001" })).toHaveLength(0);
  });
});

// Regression: the request window ends at the browser's clock, which lags the
// worker's by up to a few seconds. A live device was last heard from 2-10s ago,
// so in the final bucket only the handful heard from most recently were still
// counted, and a line chart plunged at its right edge (a pack temperature of
// ~65 drew as ~45) because that bucket was an average over a tiny, biased sample.
describe("buckets built from too few devices", () => {
  const devices = devicesIn("zypp-del");
  const MINUTE = 60_000;

  it.each([1_000, 3_000, 6_000, 9_000])("draws no bucket resting on a sliver of the fleet when the window ends %i ms behind the worker clock", (lag) => {
    const to = NOW - lag;
    const out = aggregateSeries(devices, "battery", "cell_temp_max_c", to - 6 * 60 * MINUTE, to, NOW, "count", 360)!;
    const reporting = devices.length - out.staleCount;

    // "count" aggregates to how many devices contributed to each bucket.
    for (const [, contributors] of out.points) expect(contributors).toBeGreaterThanOrEqual(Math.ceil(reporting * 0.5));
  });

  it("still draws every bucket that has most of the fleet behind it", () => {
    const to = NOW - 20_000; // well clear of any device's last reading: nothing to drop
    const out = aggregateSeries(devices, "battery", "cell_temp_max_c", to - 6 * 60 * MINUTE, to, NOW, "avg", 360)!;
    expect(out.points.length).toBeGreaterThanOrEqual(359);
  });

  it("does not drop buckets from a small group just because it is small", () => {
    const few = devices.slice(0, 3);
    const out = aggregateSeries(few, "battery", "cell_temp_max_c", NOW - 3_600_000, NOW - 20_000, NOW, "avg", 30)!;
    expect(out.points.length).toBeGreaterThan(25);
  });
});
