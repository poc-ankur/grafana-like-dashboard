/**
 * The words and colour maths behind the canvas chart: what a hover card says,
 * what a threshold line is called, and the fill's transparent ends. Kept apart
 * from uPlot so they can be tested without a canvas.
 */

import type { Series } from "../query/types";
import type { Threshold } from "../analytics/types";
import { formatValue } from "../time";

export interface TooltipRow {
  label: string;
  text: string;
  stale: boolean;
  index: number;
}

/** One row per series. A missing reading is said, never filled in. */
export function tooltipRows(series: Series[], values: ReadonlyArray<number | null | undefined>, unit?: string): TooltipRow[] {
  return series.map((s, index) => {
    const v = values[index];
    const reading = v === null || v === undefined ? "no reading" : formatValue(v, unit, Number.isInteger(v) ? 0 : 1);
    return { label: s.label, text: s.stale ? `${reading} (stale)` : reading, stale: s.stale, index };
  });
}

/** "warn 55 °C": the level in a word, so the line is not told apart by colour alone. */
export function thresholdText(t: Threshold, unit?: string): string {
  return `${t.level} ${t.value}${unit ? ` ${unit}` : ""}`;
}

/** A #rrggbb token at the given opacity; anything else becomes fully clear. */
export function withAlpha(color: string, alpha: number): string {
  if (!/^#[0-9a-f]{6}$/i.test(color)) return "transparent";
  return color + Math.round(alpha * 255).toString(16).padStart(2, "0");
}
