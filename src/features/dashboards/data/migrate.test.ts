import { describe, expect, it } from "vitest";
import { migrate, SCHEMA_VERSION } from "./migrate";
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

describe("v4 → v5", () => {
  const v4 = {
    id: "default",
    name: "Fleet overview",
    panels: [
      {
        id: "p4",
        title: "Pack temperature",
        viz: "timeseries",
        query: { stream: "battery", field: "cell_temp_max_c", extraFields: [], scope: "inherit", aggregation: "max", groupBy: "model" },
        options: { thresholds: [], decimals: 1, useCatalogThresholds: true },
        layouts: {
          board: { x: 0, y: 0, w: 6, h: 7 },
          orbit: { x: 0, y: 0, w: 6, h: 7 },
          ledger: null,
          topology: null,
        },
        meta: { createdBy: "user", prompt: null, createdAt: 4 },
      },
    ],
  };

  it("adds an explicit, empty cohort filter so every existing panel reads what it read before", () => {
    const out = migrate(4, structuredClone(v4)) as { panels: Array<{ query: Record<string, unknown> }> };
    expect(out.panels[0]!.query.cohort).toBeNull();
    expect(out.panels[0]!.query.groupBy).toBe("model");
  });

  it("produces something the v5 schema accepts", () => {
    expect(dashboardSchema.safeParse(migrate(4, structuredClone(v4))).success).toBe(true);
  });

  it("is what migrating from v1 all the way through ends with too", () => {
    const out = migrate(1, structuredClone(v1)) as { panels: Array<{ query: Record<string, unknown> }> };
    expect(out.panels[0]!.query.cohort).toBeNull();
  });

  it("accepts the new cohort grouping and filter", () => {
    const panel = structuredClone(v4.panels[0]!) as Record<string, unknown>;
    panel.query = { ...v4.panels[0]!.query, groupBy: "cohort", cohort: "B" };
    expect(dashboardSchema.safeParse({ ...v4, panels: [panel] }).success).toBe(true);
    panel.query = { ...v4.panels[0]!.query, cohort: "Z" };
    expect(dashboardSchema.safeParse({ ...v4, panels: [panel] }).success).toBe(false);
  });
});

describe("v5 → v6 (plain-language titles)", () => {
  const panel = (title: string) => ({ id: "p1", title, query: { stream: "battery", field: "soc_pct" } });
  const run = (titles: string[], description?: string) =>
    migrate(5, { id: "d", name: "d", description, panels: titles.map(panel) }) as { description?: string; panels: Array<{ title: string }> };

  it("renames titles that still match the old stock wording, cohort suffix and all", () => {
    const out = run(["Fleet SOC", "Low SOC alerts", "update_firmware failures · cohort B"]);
    expect(out.panels.map((p) => p.title)).toEqual(["Average charge", "Low battery alerts", "Firmware update failures · cohort B"]);
  });

  it("leaves a title the user edited exactly as it was", () => {
    const out = run(["My Fleet SOC", "Fleet SOC (night shift)", "Pune scooters"]);
    expect(out.panels.map((p) => p.title)).toEqual(["My Fleet SOC", "Fleet SOC (night shift)", "Pune scooters"]);
  });

  it("rewords a stock description and keeps any other", () => {
    expect(run([], "BMS signals and battery alerts. Six B1 packs are running hot right now.").description).toBe(
      "Battery readings and alerts. Six B1 battery packs are running hot right now.",
    );
    expect(run([], "Our own notes").description).toBe("Our own notes");
  });

  it("renames to exactly what a fresh seed dashboard now says", async () => {
    const { seedDashboards } = await import("./seed");
    const titles = seedDashboards().flatMap((d) => d.panels.map((p) => p.title));
    const stale = titles.filter((t) => /SOC|\(p95\)|update_firmware|no heartbeat|vs regen$|per bucket/.test(t));
    expect(stale).toEqual([]);
  });
});

describe("mergeLegacy", () => {
  it("puts a legacy dashboard in the seed slot with its id, under the seed's name and project", async () => {
    const { mergeLegacy } = await import("./migrate");
    const { seedDashboards } = await import("./seed");
    const legacy = dashboardSchema.parse(migrate(1, structuredClone(v1)));
    const merged = mergeLegacy(legacy, seedDashboards());
    expect(merged).toHaveLength(6);
    expect(merged[0]!.panels).toEqual(legacy.panels);
    expect(merged[0]!.name).toBe("Fleet Overview");
    expect(merged[0]!.projectId).toBe("zypp-del");
  });

  it("keeps a legacy dashboard with an unknown id alongside the seeds", async () => {
    const { mergeLegacy } = await import("./migrate");
    const { seedDashboards } = await import("./seed");
    const legacy = { ...dashboardSchema.parse(migrate(1, structuredClone(v1))), id: "stress" };
    expect(mergeLegacy(legacy, seedDashboards()).map((d) => d.id)).toContain("stress");
  });
});

describe("v6 Geo scatter becomes Map", () => {
  const v6 = () => ({
    id: "mine",
    name: "Mine",
    panels: [
      {
        id: "p7",
        title: "Truck positions",
        viz: "geoScatter",
        query: { stream: "gps", field: "lat", extraFields: ["lon"], scope: "inherit", aggregation: "last", groupBy: null, cohort: null },
        options: { thresholds: [], decimals: 1, useCatalogThresholds: true },
        layouts: { orbit: { x: 0, y: 0, w: 6, h: 8 }, ledger: null, topology: null, board: { x: 6, y: 5, w: 6, h: 8 } },
        meta: { createdBy: "user", prompt: null, createdAt: 1 },
      },
    ],
  });

  it("converts the panel, keeping title and layouts, and still validates", () => {
    const parsed = dashboardSchema.parse(migrate(6, v6()));
    const panel = parsed.panels[0]!;
    expect(panel.viz).toBe("map");
    expect(panel.title).toBe("Truck positions");
    expect(panel.layouts.board).toEqual({ x: 6, y: 5, w: 6, h: 8 });
    expect(panel.query.field).toBe("hdop");
    expect(panel.query.extraFields).toEqual([]);
    expect(panel.options.map).toEqual({ colorBy: "health", size: null, cluster: true });
  });

  it("is the current version", () => {
    expect(SCHEMA_VERSION).toBe(7);
  });
});
