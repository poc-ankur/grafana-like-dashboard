/** Which limit lines a chart draws, and their colours. LimitLegend names them. */

import type { Threshold } from "../../analytics/types";

export const LIMIT_COLOR: Record<Threshold["level"], string> = {
  warn: "var(--color-warn)",
  crit: "var(--color-crit)",
};

/** The ends of the scale the lines are drawn on. */
export interface LimitRange {
  lo: number;
  hi: number;
}

export const limitsInRange = (thresholds: Threshold[], { lo, hi }: LimitRange): Threshold[] => thresholds.filter((t) => t.value >= lo && t.value <= hi);
