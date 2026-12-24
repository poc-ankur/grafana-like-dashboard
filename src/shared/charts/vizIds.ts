/**
 * The vocabulary of chart types, as plain data: ids and display names, with no
 * React and no chart code. Kept apart from registry.ts (which imports every
 * chart body) so that code that only needs the names, such as the serverless
 * AI endpoint building its prompt, can import them without bundling the UI.
 * registry.ts re-exports everything here, so existing imports are unchanged.
 */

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
  "map",
] as const;
export type VizId = (typeof VIZ_IDS)[number];

/** Charts drawn from one row per device, not from a line over time. Repeats
 *  `mode` in registry.ts for code that must not load it; a test compares them. */
export const SNAPSHOT_VIZ_IDS = ["table", "histogram", "donut", "boxPlot", "funnel", "treemap", "energyBridge", "bubbleScatter", "radar"] as const satisfies readonly VizId[];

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
  map: "Map",
};
