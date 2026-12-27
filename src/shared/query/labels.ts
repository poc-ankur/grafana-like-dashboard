/**
 * The words shown for the query vocabulary.
 *
 * `avg`, `p95` and `crit` are what PanelSpec stores and what the Worker reads.
 * A fleet operator reads the screen, not the spec, so every surface that names
 * one goes through here and the stored values never have to change.
 */

import type { Threshold } from "../analytics/types.js";
import type { Aggregation } from "./types.js";

export const AGGREGATION_LABELS: Record<Aggregation, string> = {
  avg: "average",
  min: "minimum",
  max: "maximum",
  sum: "total",
  count: "count",
  last: "latest",
  p95: "95th percentile",
};

export const LEVEL_LABELS: Record<Threshold["level"], string> = {
  warn: "warning",
  crit: "critical",
};
