/** Grouping and percentile helpers that donut, box plot and (later) treemap
 *  all share — correctness here is correctness for all three at once. */

import { describe, expect, it } from "vitest";
import { groupRows, layoutTreemap, percentile, rowGroupKey, scaleText } from "./helpers";
import { makeSnapshotRow } from "../../../test/factories";

describe("rowGroupKey", () => {
  it("reads the named row field for region, model and firmware", () => {
    const row = makeSnapshotRow({ region: "Delhi", model: "EV-2W-A1", firmware: "2.4.1", health: "live" });
    expect(rowGroupKey(row, "region")).toBe("Delhi");
    expect(rowGroupKey(row, "model")).toBe("EV-2W-A1");
    expect(rowGroupKey(row, "firmware")).toBe("2.4.1");
  });

  it("falls back to health for ungrouped, fleet, or device", () => {
    const row = makeSnapshotRow({ health: "degraded" });
    expect(rowGroupKey(row, undefined)).toBe("degraded");
    expect(rowGroupKey(row, null)).toBe("degraded");
    expect(rowGroupKey(row, "fleet")).toBe("degraded");
    expect(rowGroupKey(row, "device")).toBe("degraded");
  });
});

describe("groupRows", () => {
  it("groups by the resolved key, in first-seen order", () => {
    const rows = [
      makeSnapshotRow({ deviceId: "a", region: "Delhi", stale: false }),
      makeSnapshotRow({ deviceId: "b", region: "Pune", stale: false }),
      makeSnapshotRow({ deviceId: "c", region: "Delhi", stale: false }),
    ];
    const groups = groupRows(rows, "region");
    expect(groups.map((g) => g.key)).toEqual(["Delhi", "Pune"]);
    expect(groups[0]!.rows.map((r) => r.deviceId)).toEqual(["a", "c"]);
  });

  it("excludes stale rows when grouping by region, model or firmware", () => {
    const rows = [
      makeSnapshotRow({ deviceId: "live", region: "Delhi", stale: false }),
      makeSnapshotRow({ deviceId: "dead", region: "Delhi", stale: true }),
    ];
    const groups = groupRows(rows, "region");
    expect(groups[0]!.rows.map((r) => r.deviceId)).toEqual(["live"]);
  });

  it("keeps stale rows when grouping by health — that is the one view meant to show them", () => {
    const rows = [
      makeSnapshotRow({ deviceId: "live", health: "live", stale: false }),
      makeSnapshotRow({ deviceId: "dead", health: "stale", stale: true }),
    ];
    const groups = groupRows(rows, undefined);
    expect(groups.map((g) => g.key).sort()).toEqual(["live", "stale"]);
  });
});

describe("percentile", () => {
  it("returns the exact value for p0, p50 (odd count) and p100", () => {
    const sorted = [10, 20, 30, 40, 50];
    expect(percentile(sorted, 0)).toBe(10);
    expect(percentile(sorted, 0.5)).toBe(30);
    expect(percentile(sorted, 1)).toBe(50);
  });

  it("interpolates between the two nearest ranks for an even count", () => {
    const sorted = [10, 20, 30, 40];
    expect(percentile(sorted, 0.5)).toBe(25);
  });

  it("handles a single value and an empty array without throwing", () => {
    expect(percentile([42], 0.5)).toBe(42);
    expect(percentile([], 0.5)).toBe(0);
  });
});

describe("layoutTreemap", () => {
  it("covers the whole rectangle with no gaps or overlaps, by total area", () => {
    const items = [
      { key: "a", value: 40 },
      { key: "b", value: 30 },
      { key: "c", value: 20 },
      { key: "d", value: 10 },
    ];
    const rects = layoutTreemap(items, 0, 0, 100, 50);
    const totalArea = rects.reduce((sum, r) => sum + r.w * r.h, 0);
    expect(totalArea).toBeCloseTo(100 * 50, 5);
  });

  it("gives every rectangle an area proportional to its own value", () => {
    const items = [
      { key: "big", value: 75 },
      { key: "small", value: 25 },
    ];
    const rects = layoutTreemap(items, 0, 0, 100, 100);
    const big = rects.find((r) => r.key === "big")!;
    const small = rects.find((r) => r.key === "small")!;
    expect(big.w * big.h).toBeCloseTo(7500, 5);
    expect(small.w * small.h).toBeCloseTo(2500, 5);
  });

  it("returns one rectangle filling the whole area for a single item", () => {
    const rects = layoutTreemap([{ key: "only", value: 10 }], 0, 0, 40, 20);
    expect(rects).toEqual([{ key: "only", value: 10, x: 0, y: 0, w: 40, h: 20 }]);
  });

  it("returns nothing for no items or a zero total", () => {
    expect(layoutTreemap([], 0, 0, 10, 10)).toEqual([]);
    expect(layoutTreemap([{ key: "a", value: 0 }, { key: "b", value: 0 }], 0, 0, 10, 10)).toEqual([]);
  });
});

describe('scaleText', () => {
  it('writes zero without decimals, with its unit', () => {
    expect(scaleText(0, 'kWh', 1)).toBe('0 kWh')
    expect(scaleText(0, undefined, 2)).toBe('0')
  })

  it('writes other values with the given decimals and the unit', () => {
    expect(scaleText(3.14159, 'kWh', 1)).toBe('3.1 kWh')
    expect(scaleText(62, '°C', 0)).toBe('62 °C')
    expect(scaleText(-4.25, undefined, 1)).toBe('-4.3')
  })

  it('groups thousands, like the rest of the app', () => {
    expect(scaleText(12345.6, 'W', 1)).toBe('12,346 W')
  })
})
