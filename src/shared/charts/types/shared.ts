/**
 * The one prop shape every registered chart Body receives (see ../registry.ts).
 * Most fields are read by only one or two types — each is annotated with
 * which — but sharing one shape is what lets the registry dispatch
 * generically instead of through a switch, and lets registry.test.ts render
 * every type through one code path rather than special-casing each.
 */

import type { ReactElement } from "react";
import type { Freshness, Series, SnapshotRow, TrackData } from "../../query/types";
import type { Threshold } from "../../analytics/types";
import type { Outlier } from "../../analytics/stats";

export interface ChartProps {
  series: Series[];
  rows: SnapshotRow[];
  unit?: string;
  decimals: number;
  thresholds: Threshold[];
  /** stateTimeline only — the enum field's declared states. */
  stream: string;
  field: string;
  /** gauge only — the scale's ends. */
  min: number;
  max: number;
  /** table only. */
  onPickDevice: (deviceId: string) => void;
  /** timeseries only. */
  fill: boolean;
  themeKey: string;
  outliers: Outlier[];
  /** donut, boxPlot, treemap, energyBridge only — which SnapshotRow field to
   *  group by. "region", "model" and "firmware" are real row fields;
   *  anything else (no grouping, "fleet", "device") falls back to grouping
   *  by health, which is always present and always a meaningful share to
   *  show. */
  groupBy?: string | null;
  /** funnel only — the scope-wide counts (not limited by the row sample
   *  cap), so a funnel stage can be a real number, not an estimate dressed
   *  up as one. */
  freshness?: Freshness;
  /** rangeBars only — a second and third query, same window, forced to
   *  "min" and "max". Undefined while loading or under device scope (where
   *  there is only one device's own reading, and a band would be nothing to
   *  show): the body falls back to the single line it already has. */
  bandMin?: Series[];
  bandMax?: Series[];
  /** energyBridge and radar only — the same query, shifted back by one
   *  window's span, for a before/after comparison. Undefined while loading:
   *  energyBridge falls back to showing only the current total; radar falls
   *  back to one polygon instead of two. */
  previousRows?: SnapshotRow[];
  /** map only — positions at the latest step, and everything else the map
   *  is told (see MapView). */
  track?: TrackData;
  map?: MapView;
  /** bubbleScatter and radar only — field keys past the first
   *  (ADR 0002's additive `query.extraFields`), in the same order as
   *  `row.extraValues`. Empty for every other type. */
  extraFields: string[];
}

/** What a Map panel is told by the page that owns its queries. */
export interface MapView {
  colorBy: "health" | "value";
  cluster: boolean;
  valueLabel: string;
  sizeLabel: string | null;
  /** Set under device scope: that device is selected and cannot be cleared. */
  scopedDeviceId: string | null;
  selectedId: string | null;
  onSelect: (deviceId: string | null) => void;
  /** Asks for the window's history; `history` arrives later. */
  onStartPlayback: () => void;
  onStopPlayback: () => void;
  playbackRequested: boolean;
  history: TrackData | null;
  trail: TrackData | null;
}

export type ChartComponent = (props: ChartProps) => ReactElement | null;
