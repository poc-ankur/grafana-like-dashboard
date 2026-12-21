/**
 * Chart registry — the vocabulary of visualization kinds, and the one place
 * "every chart type handles all six states" is mechanically checkable (see
 * registry.test.ts; the 3-empties/loading/error states are PanelShell's job,
 * universally, so what's checked here is the one state a Body can still get
 * wrong on its own: drawing a stale series or row as if it were live).
 *
 * `shared/` owns this, not `features/dashboards/`, because every Dashboards
 * view style reads the same charts, not just one — the same reasoning that
 * already put the field catalog in `shared/catalog/streams.ts`.
 * `features/dashboards/domain/panelSpec.ts` imports `VIZ_IDS` from here to
 * build its persisted schema's enum, rather than the other way around:
 * `shared/` must never import from `features/` (CLAUDE.md §3).
 */

import { BarBody } from "./types/BarBody";
import { BoxPlotBody } from "./types/BoxPlotBody";
import { BubbleScatterBody } from "./types/BubbleScatterBody";
import { CalendarBody } from "./types/CalendarBody";
import { DonutBody } from "./types/DonutBody";
import { EnergyBridgeBody } from "./types/EnergyBridgeBody";
import { FunnelBody } from "./types/FunnelBody";
import { GaugeBody } from "./types/GaugeBody";
import { GeoScatterBody } from "./types/GeoScatterBody";
import { HeatmapBody } from "./types/HeatmapBody";
import { HistogramBody } from "./types/HistogramBody";
import { RadarBody } from "./types/RadarBody";
import { RangeBarsBody } from "./types/RangeBarsBody";
import { StateTimelineBody } from "./types/StateTimelineBody";
import { StatBody } from "./types/StatBody";
import { TableBody } from "./types/TableBody";
import { TimeseriesBody } from "./types/TimeseriesBody";
import { TreemapBody } from "./types/TreemapBody";
import { UptimeStripBody } from "./types/UptimeStripBody";
import type { IconName } from "../ui/Icon";
import type { ChartComponent } from "./types/shared";

export const VIZ_IDS = [
  "timeseries",
  "stat",
  "bar",
  "table",
  "stateTimeline",
  "gauge",
  "histogram",
  "donut",
  "boxPlot",
  "heatmap",
  "rangeBars",
  "uptimeStrip",
  "funnel",
  "treemap",
  "calendar",
  "energyBridge",
  "bubbleScatter",
  "radar",
  "geoScatter",
] as const;
export type VizId = (typeof VIZ_IDS)[number];

export const VIZ_LABELS: Record<VizId, string> = {
  timeseries: "Line chart",
  stat: "Single stat",
  bar: "Bar chart",
  table: "Table",
  stateTimeline: "State timeline",
  gauge: "Gauge",
  histogram: "Histogram",
  donut: "Donut",
  boxPlot: "Box plot",
  heatmap: "Heatmap",
  rangeBars: "Range bars",
  uptimeStrip: "Uptime strip",
  funnel: "Health funnel",
  treemap: "Treemap",
  calendar: "Calendar",
  energyBridge: "Energy bridge",
  bubbleScatter: "Bubble scatter",
  radar: "Radar",
  geoScatter: "Geo scatter",
};

/** The icon each type is drawn with in the editor's picker. */
export const VIZ_ICONS: Record<VizId, IconName> = {
  timeseries: "vizLine",
  stat: "vizStat",
  bar: "vizBar",
  table: "vizTable",
  stateTimeline: "vizStates",
  gauge: "vizGauge",
  histogram: "vizHistogram",
  donut: "vizDonut",
  boxPlot: "vizBox",
  heatmap: "vizHeatmap",
  rangeBars: "vizRange",
  uptimeStrip: "vizUptime",
  funnel: "vizFunnel",
  treemap: "vizTreemap",
  calendar: "vizCalendar",
  energyBridge: "vizEnergy",
  bubbleScatter: "vizBubble",
  radar: "vizRadar",
  geoScatter: "vizGeo",
};

/**
 * What the user is trying to see, not what the chart is called: people arrive
 * at the picker with a question ("how is it changing?", "is it healthy?"), and
 * a flat list of 19 names makes them scan every one. Every type is in exactly
 * one group (checked by registry.test). Within a group the more general type
 * comes first.
 */
export const VIZ_GROUPS: readonly { id: string; label: string; types: readonly VizId[] }[] = [
  { id: "trend", label: "Change over time", types: ["timeseries", "heatmap", "rangeBars", "calendar"] },
  { id: "now", label: "Current value", types: ["stat", "gauge"] },
  { id: "compare", label: "Compare", types: ["bar", "radar", "energyBridge"] },
  { id: "spread", label: "Spread and share", types: ["histogram", "boxPlot", "donut", "treemap"] },
  { id: "health", label: "Status and health", types: ["stateTimeline", "uptimeStrip", "funnel"] },
  { id: "where", label: "Location and relationships", types: ["geoScatter", "bubbleScatter"] },
  { id: "list", label: "Lists", types: ["table"] },
];

export interface VizDefinition {
  label: string;
  /** Which shape of query result this type reads (shared/query/types.ts). */
  mode: "timeseries" | "snapshot";
  /** How many fields this type's query needs (ADR 0002). Every other type is
   *  1; bubbleScatter and geoScatter are 2; radar is "n" (3 or more axes —
   *  field plus at least 2 of `query.extraFields`, or the body says so
   *  rather than draw a 2-point "polygon"). */
  fieldArity: 1 | 2 | "n";
  Body: ChartComponent;
}

export const VIZ_REGISTRY: Record<VizId, VizDefinition> = {
  timeseries: { label: VIZ_LABELS.timeseries, mode: "timeseries", fieldArity: 1, Body: TimeseriesBody },
  stat: { label: VIZ_LABELS.stat, mode: "timeseries", fieldArity: 1, Body: StatBody },
  gauge: { label: VIZ_LABELS.gauge, mode: "timeseries", fieldArity: 1, Body: GaugeBody },
  bar: { label: VIZ_LABELS.bar, mode: "timeseries", fieldArity: 1, Body: BarBody },
  table: { label: VIZ_LABELS.table, mode: "snapshot", fieldArity: 1, Body: TableBody },
  stateTimeline: { label: VIZ_LABELS.stateTimeline, mode: "timeseries", fieldArity: 1, Body: StateTimelineBody },
  histogram: { label: VIZ_LABELS.histogram, mode: "snapshot", fieldArity: 1, Body: HistogramBody },
  donut: { label: VIZ_LABELS.donut, mode: "snapshot", fieldArity: 1, Body: DonutBody },
  boxPlot: { label: VIZ_LABELS.boxPlot, mode: "snapshot", fieldArity: 1, Body: BoxPlotBody },
  heatmap: { label: VIZ_LABELS.heatmap, mode: "timeseries", fieldArity: 1, Body: HeatmapBody },
  rangeBars: { label: VIZ_LABELS.rangeBars, mode: "timeseries", fieldArity: 1, Body: RangeBarsBody },
  uptimeStrip: { label: VIZ_LABELS.uptimeStrip, mode: "timeseries", fieldArity: 1, Body: UptimeStripBody },
  funnel: { label: VIZ_LABELS.funnel, mode: "snapshot", fieldArity: 1, Body: FunnelBody },
  treemap: { label: VIZ_LABELS.treemap, mode: "snapshot", fieldArity: 1, Body: TreemapBody },
  calendar: { label: VIZ_LABELS.calendar, mode: "timeseries", fieldArity: 1, Body: CalendarBody },
  energyBridge: { label: VIZ_LABELS.energyBridge, mode: "snapshot", fieldArity: 1, Body: EnergyBridgeBody },
  bubbleScatter: { label: VIZ_LABELS.bubbleScatter, mode: "snapshot", fieldArity: 2, Body: BubbleScatterBody },
  radar: { label: VIZ_LABELS.radar, mode: "snapshot", fieldArity: "n", Body: RadarBody },
  geoScatter: { label: VIZ_LABELS.geoScatter, mode: "snapshot", fieldArity: 2, Body: GeoScatterBody },
};
