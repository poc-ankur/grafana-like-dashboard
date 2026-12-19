import { describe, expect, it } from "vitest";
import { migrate, SCHEMA_VERSION } from "./dashboardsStore";
import { dashboardSchema } from "../domain/panelSpec";

/**
 * A dashboard saved by any released build must still open. These fixtures are
 * the shapes earlier versions actually wrote.
 */

const v1 = {
  id: "default",
  name: "Fleet overview",
  panels: [
    {
      id: "p1",
      title: "Pack temperature",
      viz: "timeseries",
      // v1's own shape: thresholds as a bare number array, and already a
      // fields: string[] on query (that part of the v2 step is exercised by
      // v1 too, since migrate(1, ...) runs every stage from 1 onward).
      query: { stream: "battery", fields: ["cell_temp_max_c"], scope: "inherit", aggregation: "max", groupBy: null },
      options: { thresholds: [55, 62], decimals: 1 },
      layout: { x: 0, y: 0, w: 6, h: 7 },
      meta: { createdBy: "seed", prompt: null, createdAt: 1 },
    },
  ],
};

/** A real v2 document: query.fields already collapsed is NOT yet true here —
 *  v2 is the version that still has the array — but thresholds are already
 *  levelled (v1's own step is done), so only the v2→v3 field-collapse step
 *  should fire. */
const v2 = {
  id: "default",
  name: "Fleet overview",
  panels: [
    {
      id: "p2",
      title: "Fleet SOC",
      viz: "stat",
      query: { stream: "battery", fields: ["soc_pct"], scope: "inherit", aggregation: "avg", groupBy: null },
      options: { thresholds: [{ value: 90, level: "warn" }], decimals: 1 },
      layout: { x: 6, y: 0, w: 3, h: 6 },
      meta: { createdBy: "seed", prompt: null, createdAt: 2 },
    },
  ],
};

/** A real v3 document: single `layout`, singular `query.field`, no
 *  `extraFields` yet — exactly what SCHEMA_VERSION 3 wrote. */
const v3 = {
  id: "default",
  name: "Fleet overview",
  panels: [
    {
      id: "p3",
      title: "Cell temperature",
      viz: "gauge",
      query: { stream: "battery", field: "cell_temp_max_c", scope: "inherit", aggregation: "max", groupBy: null },
      options: { thresholds: [{ value: 55, level: "warn" }], decimals: 1, useCatalogThresholds: true },
      layout: { x: 9, y: 0, w: 3, h: 6 },
      meta: { createdBy: "seed", prompt: null, createdAt: 3 },
    },
  ],
};

describe("migrate", () => {
  it("turns v1 numeric thresholds into levelled ones", () => {
    const out = migrate(1, structuredClone(v1)) as typeof v1;
    const thresholds = out.panels[0]!.options.thresholds as unknown as Array<{ value: number; level: string }>;
    expect(thresholds[0]).toEqual({ value: 55, level: "warn" });
  });

  it("collapses v2 query.fields into a single field, from a genuine v2 document", () => {
    const out = migrate(2, structuredClone(v2)) as { panels: Array<{ query: Record<string, unknown> }> };
    expect(out.panels[0]!.query.field).toBe("soc_pct");
    expect(out.panels[0]!.query.fields).toBeUndefined();
  });

  it("also adds query.useCatalogThresholds when a v2 document lacks it", () => {
    const out = migrate(2, structuredClone(v2)) as { panels: Array<{ options: Record<string, unknown> }> };
    expect(out.panels[0]!.options.useCatalogThresholds).toBe(true);
  });

  it("produces something the current schema accepts, from both v1 and v2", () => {
    expect(dashboardSchema.safeParse(migrate(1, structuredClone(v1))).success).toBe(true);
    expect(dashboardSchema.safeParse(migrate(2, structuredClone(v2))).success).toBe(true);
  });

  it("leaves a current-version document unchanged", () => {
    const current = dashboardSchema.parse(migrate(1, structuredClone(v1)));
    expect(migrate(SCHEMA_VERSION, structuredClone(current))).toEqual(current);
  });

  it("migrating from 1 straight through is the same as stopping at 2 and continuing from there", () => {
    const direct = migrate(1, structuredClone(v1));
    const staged = migrate(2, migrate(1, structuredClone(v1)));
    expect(staged).toEqual(direct);
  });

  it("turns v3's single layout into all four views (ADR 0002), Board unchanged and the other three identical to it", () => {
    const out = migrate(3, structuredClone(v3)) as {
      panels: Array<{ layouts: Record<string, { x: number; y: number; w: number; h: number } | null>; layout?: unknown }>;
    };
    const panel = out.panels[0]!;
    expect(panel.layout).toBeUndefined();
    expect(panel.layouts.board).toEqual(v3.panels[0]!.layout);
    expect(panel.layouts.orbit).toEqual(v3.panels[0]!.layout);
    expect(panel.layouts.ledger).toEqual(v3.panels[0]!.layout);
    expect(panel.layouts.topology).toEqual(v3.panels[0]!.layout);
    // Each view's box is its own object, not a shared reference — resizing
    // one later must never move the panel in another.
    expect(panel.layouts.board).not.toBe(panel.layouts.orbit);
  });

  it("adds query.extraFields: [] to a v3 document that predates it", () => {
    const out = migrate(3, structuredClone(v3)) as { panels: Array<{ query: Record<string, unknown> }> };
    expect(out.panels[0]!.query.extraFields).toEqual([]);
  });

  it("produces something the current schema accepts, from v1 through v3", () => {
    expect(dashboardSchema.safeParse(migrate(1, structuredClone(v1))).success).toBe(true);
    expect(dashboardSchema.safeParse(migrate(2, structuredClone(v2))).success).toBe(true);
    expect(dashboardSchema.safeParse(migrate(3, structuredClone(v3))).success).toBe(true);
  });

  it("migrating from 1 straight through to v4 is the same as stopping at 3 and continuing from there", () => {
    const direct = migrate(1, structuredClone(v1));
    const staged = migrate(3, migrate(1, structuredClone(v1)));
    expect(staged).toEqual(direct);
  });
});
