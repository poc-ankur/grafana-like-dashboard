/**
 * PanelSpec — the single contract.
 *
 * The panel editor writes this, IndexedDB stores this, the query layer reads
 * this, and the model returns this. One schema means the four cannot drift,
 * and it means an AI response is validated structurally rather than trusted.
 */

import { z } from "zod";
import { getField, getStream, STREAMS } from "../../../shared/catalog/streams";
import { VIZ_IDS, VIZ_LABELS, type VizId } from "../../../shared/charts/vizIds";

/** The vocabulary of visualization kinds lives in `shared/charts/registry.ts`
 *  — every Dashboards view style reads the same charts, so `shared/` owns it,
 *  the same way it already owns the field catalog. Re-exported here so the
 *  rest of this feature keeps calling them `VIZ_TYPES`/`VizType`. */
export const VIZ_TYPES = VIZ_IDS;
export type VizType = VizId;
export { VIZ_LABELS };

/**
 * The smallest a panel of this kind can go before it stops being readable —
 * not gridEngine's generic MIN_W/MIN_H (2x3), which is sized to let a drag
 * land anywhere, not to keep a chart legible. Auto-fit shrinks down to this
 * floor and no further.
 */
export const READABLE_MIN: Record<VizType, { w: number; h: number }> = {
  timeseries: { w: 4, h: 6 },
  stat: { w: 3, h: 5 },
  bar: { w: 4, h: 5 },
  table: { w: 5, h: 6 },
  stateTimeline: { w: 4, h: 4 },
  gauge: { w: 3, h: 6 },
  histogram: { w: 4, h: 6 },
  donut: { w: 3, h: 6 },
  boxPlot: { w: 4, h: 6 },
  heatmap: { w: 4, h: 6 },
  rangeBars: { w: 4, h: 6 },
  uptimeStrip: { w: 4, h: 4 },
  funnel: { w: 3, h: 6 },
  treemap: { w: 4, h: 6 },
  calendar: { w: 4, h: 5 },
  energyBridge: { w: 4, h: 6 },
  bubbleScatter: { w: 4, h: 6 },
  radar: { w: 4, h: 6 },
  map: { w: 4, h: 6 },
};

export function readableMin(viz: VizType): { w: number; h: number } {
  return READABLE_MIN[viz];
}

export const thresholdSchema = z.object({
  value: z.number(),
  level: z.enum(["warn", "crit"]),
});

/** Map panel settings (v7). The query's stream and field are the reading that
 *  colours the markers; position always comes from GPS. */
export const mapOptionsSchema = z.object({
  colorBy: z.enum(["health", "value"]).default("health"),
  size: z.object({ stream: z.string().min(1), field: z.string().min(1) }).nullable().default(null),
  cluster: z.boolean().default(true),
});
export type MapOptions = z.infer<typeof mapOptionsSchema>;

export const panelLayoutSchema = z.object({
  x: z.number().int().min(0).max(11),
  y: z.number().int().min(0),
  w: z.number().int().min(2).max(12),
  h: z.number().int().min(2).max(16),
});

/**
 * The four Dashboards layout styles (see docs/ui-revamp-plan.md and
 * ADR 0002). Each is a switchable composition of the same panels, all of
 * them editable — so each panel needs its own position per style, not one
 * shared box.
 */
export const DASH_VIEWS = ["orbit", "ledger", "topology", "board"] as const;
export type DashView = (typeof DASH_VIEWS)[number];

/**
 * `null` for a view means the panel is not placed in that view's grid — it
 * still exists (its query, options and identity are shared across all four),
 * it simply has no slot there. That is what makes "remove from this view"
 * and "delete the panel" two different, honest actions instead of one.
 */
export const panelLayoutsSchema = z.object({
  orbit: panelLayoutSchema.nullable(),
  ledger: panelLayoutSchema.nullable(),
  topology: panelLayoutSchema.nullable(),
  board: panelLayoutSchema.nullable(),
});

export const panelSpecSchema = z.object({
  id: z.string().min(1),
  title: z.string().min(1).max(80),
  viz: z.enum(VIZ_TYPES),

  query: z.object({
    stream: z.string().min(1),
    field: z.string().min(1),
    /** Additive (ADR 0002): only bubble scatter and radar read this; every
     *  other visualization ignores it and it defaults to empty. */
    extraFields: z.array(z.string()).default([]),
    scope: z.enum(["inherit", "fleet", "device"]).default("inherit"),
    groupBy: z.enum(["fleet", "region", "model", "firmware", "cohort", "device"]).nullish(),
    /** v5: pin the panel to one rollout cohort (a device metadata tag), so
     *  "OTA success for cohort B" is a panel, not a scope-bar setting. */
    cohort: z.enum(["A", "B", "C", "D"]).nullish(),
    aggregation: z.enum(["avg", "min", "max", "sum", "count", "last", "p95"]).default("avg"),
  }),

  options: z.object({
    unit: z.string().nullish(),
    decimals: z.number().int().min(0).max(4).default(1),
    thresholds: z.array(thresholdSchema).default([]),
    /** Inherit the catalog's thresholds when the panel defines none. */
    useCatalogThresholds: z.boolean().default(true),
    map: mapOptionsSchema.nullish(),
  }),

  layouts: panelLayoutsSchema,

  meta: z.object({
    createdBy: z.enum(["user", "ai", "seed"]),
    prompt: z.string().nullish(),
    createdAt: z.number(),
  }),
});

export type PanelSpec = z.infer<typeof panelSpecSchema>;
export type PanelThreshold = z.infer<typeof thresholdSchema>;
export type PanelLayout = z.infer<typeof panelLayoutSchema>;

export const dashboardSchema = z.object({
  id: z.string(),
  name: z.string(),
  /** The project this dashboard opens on (v5). Optional: a user dashboard
   *  saved before v5 has none and simply keeps the current scope. */
  projectId: z.string().optional(),
  /** One line under the title saying what the dashboard is for (v5). */
  description: z.string().optional(),
  panels: z.array(panelSpecSchema),
});
export type Dashboard = z.infer<typeof dashboardSchema>;

let counter = 0;
export function newPanelId(): string {
  counter += 1;
  return `p${Date.now().toString(36)}${counter.toString(36)}`;
}

/** Thresholds actually drawn: the panel's own, each once however often it was
 *  added, or the catalog's if it defers. */
export function effectiveThresholds(spec: PanelSpec): PanelThreshold[] {
  const own = spec.options.thresholds;
  if (own.length > 0) return own.filter((t, i) => own.findIndex((o) => o.level === t.level && o.value === t.value) === i);
  if (!spec.options.useCatalogThresholds) return [];
  const field = getField(spec.query.stream, spec.query.field);
  const out: PanelThreshold[] = [];
  if (field?.warnAbove !== undefined) out.push({ value: field.warnAbove, level: "warn" });
  if (field?.critAbove !== undefined) out.push({ value: field.critAbove, level: "crit" });
  return out;
}

export function unitFor(spec: PanelSpec): string | undefined {
  return spec.options.unit ?? getField(spec.query.stream, spec.query.field)?.unit;
}

/** The map settings in force. A panel that has none (switched to Map in the
 *  editor) colours by its reading, or by health when that reading is GPS. */
export function mapOptions(spec: PanelSpec): MapOptions {
  const options: MapOptions = spec.options.map ?? { colorBy: spec.query.stream === "gps" ? "health" : "value", size: null, cluster: true };
  // A coordinate is where the marker is, never a reading to colour it by.
  return isCoordinate(spec.query.stream, spec.query.field) ? { ...options, colorBy: "health" } : options;
}

export function isCoordinate(stream: string, field: string): boolean {
  return stream === "gps" && (field === "lat" || field === "lon");
}

/** A spec with everything defaulted — what the editor and the AI layer build on.
 *  `layout` is one convenience box, not one per view: a brand-new panel starts
 *  out identical in all four views, and `dashboardsStore.addPanel` re-slots
 *  each view independently against whatever else is already there. */
export function makePanel(partial: {
  title: string;
  viz: VizType;
  stream: string;
  field: string;
  extraFields?: string[];
  aggregation?: PanelSpec["query"]["aggregation"];
  groupBy?: PanelSpec["query"]["groupBy"];
  cohort?: PanelSpec["query"]["cohort"];
  map?: Partial<MapOptions>;
  layout?: Partial<PanelLayout>;
  createdBy?: PanelSpec["meta"]["createdBy"];
  prompt?: string;
}): PanelSpec {
  const layout = { x: 0, y: 0, w: 6, h: 7, ...partial.layout };
  // A sum of whole-number fields is a count of devices or events: "287
  // devices", never "287.0". An average of the same field is a rate and keeps
  // its decimal.
  // A platform-computed stream is a device count, summed whatever is asked.
  const aggregation = getStream(partial.stream)?.derived ? "sum" : (partial.aggregation ?? "avg");
  const wholeNumbers =
    getField(partial.stream, partial.field)?.integer === true && aggregation !== "avg" && aggregation !== "p95";
  return panelSpecSchema.parse({
    id: newPanelId(),
    title: partial.title,
    viz: partial.viz,
    query: {
      stream: partial.stream,
      field: partial.field,
      extraFields: partial.extraFields ?? [],
      scope: "inherit",
      groupBy: partial.groupBy ?? null,
      cohort: partial.cohort ?? null,
      aggregation,
    },
    options: { thresholds: [], useCatalogThresholds: true, decimals: wholeNumbers ? 0 : 1, map: partial.map ?? null },
    layouts: {
      orbit: { ...layout },
      ledger: { ...layout },
      topology: { ...layout },
      board: { ...layout },
    },
    meta: {
      createdBy: partial.createdBy ?? "user",
      prompt: partial.prompt ?? null,
      createdAt: Date.now(),
    },
  });
}

/** Does this stream/field pair exist? Used before accepting any model output. */
export function fieldExists(stream: string, field: string): boolean {
  return Boolean(getStream(stream) && getField(stream, field));
}

export interface CatalogEntry {
  stream: string;
  field: string;
  label: string;
  unit?: string;
  kind: string;
  description?: string;
}

/** Flat catalog, handed to the model as its entire vocabulary. */
export function catalogEntries(): CatalogEntry[] {
  return STREAMS.flatMap((s) =>
    s.fields.map((f) => ({
      stream: s.name,
      field: f.key,
      label: f.label,
      unit: f.unit,
      kind: f.kind,
      description: f.description,
    })),
  );
}
