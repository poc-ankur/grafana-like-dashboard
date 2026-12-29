/**
 * PanelSpec — effectiveThresholds's catalog fallback, and the schema's own
 * bounds. Everything that persists or queries reads this contract, so its
 * edge cases matter more than most.
 */

import { describe, expect, it } from "vitest";
import { effectiveThresholds, fieldExists, makePanel, panelSpecSchema, unitFor } from "./panelSpec";

describe("effectiveThresholds", () => {
  it("uses the panel's own thresholds when it defines any", () => {
    const spec = makePanel({ title: "x", viz: "gauge", stream: "battery", field: "cell_temp_max_c" });
    spec.options.thresholds = [{ value: 10, level: "warn" }];
    expect(effectiveThresholds(spec)).toEqual([{ value: 10, level: "warn" }]);
  });

  // "Add threshold" pressed twice gives two identical limits, and the charts key
  // each one by its level and value.
  it("draws a repeated threshold once, and keeps the same value at another level", () => {
    const spec = makePanel({ title: "x", viz: "gauge", stream: "battery", field: "cell_temp_max_c" });
    spec.options.thresholds = [{ value: 0, level: "warn" }, { value: 0, level: "warn" }, { value: 0, level: "crit" }];
    expect(effectiveThresholds(spec)).toEqual([{ value: 0, level: "warn" }, { value: 0, level: "crit" }]);
  });

  it("falls back to the catalog's thresholds when the panel has none and defers to the catalog", () => {
    const spec = makePanel({ title: "x", viz: "gauge", stream: "battery", field: "cell_temp_max_c" });
    const out = effectiveThresholds(spec);
    expect(out.length).toBeGreaterThan(0);
    expect(out.some((t) => t.level === "warn")).toBe(true);
  });

  it("returns nothing when the panel opts out of catalog thresholds and defines none of its own", () => {
    const spec = makePanel({ title: "x", viz: "gauge", stream: "battery", field: "cell_temp_max_c" });
    spec.options.useCatalogThresholds = false;
    expect(effectiveThresholds(spec)).toEqual([]);
  });

  it("returns nothing for a field the catalog has no thresholds for", () => {
    const spec = makePanel({ title: "x", viz: "stat", stream: "battery", field: "soh_pct" });
    // soh_pct has no warnAbove/critAbove in the catalog.
    expect(effectiveThresholds(spec)).toEqual([]);
  });
});

describe("unitFor", () => {
  it("prefers the panel's own unit override", () => {
    const spec = makePanel({ title: "x", viz: "stat", stream: "battery", field: "soc_pct" });
    spec.options.unit = "widgets";
    expect(unitFor(spec)).toBe("widgets");
  });

  it("falls back to the catalog's unit", () => {
    const spec = makePanel({ title: "x", viz: "stat", stream: "battery", field: "soc_pct" });
    expect(unitFor(spec)).toBe("%");
  });
});

describe("fieldExists", () => {
  it("is true for a real stream/field pair", () => {
    expect(fieldExists("battery", "soc_pct")).toBe(true);
  });

  it("is false for an unknown field on a real stream", () => {
    expect(fieldExists("battery", "ghost")).toBe(false);
  });

  it("is false for an unknown stream entirely", () => {
    expect(fieldExists("ghost", "soc_pct")).toBe(false);
  });
});

describe("panelSpecSchema bounds", () => {
  const base = makePanel({ title: "x", viz: "stat", stream: "battery", field: "soc_pct" });

  it("rejects an empty title", () => {
    expect(panelSpecSchema.safeParse({ ...base, title: "" }).success).toBe(false);
  });

  it("rejects a title over 80 characters but accepts exactly 80", () => {
    expect(panelSpecSchema.safeParse({ ...base, title: "x".repeat(81) }).success).toBe(false);
    expect(panelSpecSchema.safeParse({ ...base, title: "x".repeat(80) }).success).toBe(true);
  });

  it("rejects layout bounds outside the grid: x past column 11, w past 12, h past 16", () => {
    expect(
      panelSpecSchema.safeParse({ ...base, layouts: { ...base.layouts, board: { ...base.layouts.board, x: 12 } } }).success,
    ).toBe(false);
    expect(
      panelSpecSchema.safeParse({ ...base, layouts: { ...base.layouts, board: { ...base.layouts.board, w: 13 } } }).success,
    ).toBe(false);
    expect(
      panelSpecSchema.safeParse({ ...base, layouts: { ...base.layouts, board: { ...base.layouts.board, h: 17 } } }).success,
    ).toBe(false);
    expect(
      panelSpecSchema.safeParse({ ...base, layouts: { ...base.layouts, board: { ...base.layouts.board, h: 16 } } }).success,
    ).toBe(true);
  });

  it("accepts a view set to null — not placed in that view's grid", () => {
    expect(panelSpecSchema.safeParse({ ...base, layouts: { ...base.layouts, orbit: null } }).success).toBe(true);
  });

  it("rejects a non-finite threshold value", () => {
    const withBadThreshold = { ...base, options: { ...base.options, thresholds: [{ value: Number.NaN, level: "warn" }] } };
    expect(panelSpecSchema.safeParse(withBadThreshold).success).toBe(false);
  });
});

describe("makePanel decimals", () => {
  it("shows a summed count of devices as a whole number", () => {
    expect(makePanel({ title: "Offline", viz: "stat", stream: "connectivity", field: "devices_offline", aggregation: "sum" }).options.decimals).toBe(0);
  });

  it("keeps a decimal for an average of a count, which is a rate", () => {
    expect(makePanel({ title: "Faults", viz: "stat", stream: "motor", field: "mcu_fault_count", aggregation: "avg" }).options.decimals).toBe(1);
  });

  it("keeps a decimal for continuous signals", () => {
    expect(makePanel({ title: "Temp", viz: "stat", stream: "battery", field: "cell_temp_max_c", aggregation: "sum" }).options.decimals).toBe(1);
  });

  it("carries a cohort filter, defaulting to none", () => {
    expect(makePanel({ title: "x", viz: "stat", stream: "action_status", field: "failed" }).query.cohort).toBeNull();
    expect(makePanel({ title: "x", viz: "stat", stream: "action_status", field: "failed", cohort: "B" }).query.cohort).toBe("B");
  });
});
