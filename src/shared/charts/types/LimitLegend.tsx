/**
 * Names the limit lines drawn across a chart, in words: the level is never told
 * by colour alone. A limit outside the values on show has no line to point at,
 * and stretching the scale to reach it would squash the data, so it is said here
 * instead. Without that, "no line" would read as "no limit".
 */

import type { Threshold } from "../../analytics/types";
import { formatValue } from "../../time";
import { LIMIT_COLOR, type LimitRange } from "./limits";

interface LimitLegendProps {
  thresholds: Threshold[];
  unit?: string;
  decimals: number;
  /** Left out by a chart whose scale always reaches every limit. */
  range?: LimitRange;
  /** For a chart that already has a list called "Legend". */
  label?: string;
}

export function LimitLegend({ thresholds, unit, decimals, range, label = "Legend" }: LimitLegendProps) {
  if (thresholds.length === 0) return null;
  const where = (value: number) => (!range ? "" : value > range.hi ? ", above this range" : value < range.lo ? ", below this range" : "");
  return (
    <ul aria-label={label} className="mt-1.5 flex shrink-0 flex-wrap gap-x-3 gap-y-0.5 text-[12px] text-muted">
      {[...thresholds]
        .sort((a, b) => a.value - b.value)
        .map((t) => (
          <li key={`${t.level}-${t.value}`} className="flex items-center gap-1">
            {where(t.value) === "" && <i aria-hidden="true" className="inline-block h-3 w-0.5" style={{ background: LIMIT_COLOR[t.level] }} />}
            {t.level === "crit" ? "critical" : "warning"} at {formatValue(t.value, unit, Number.isInteger(t.value) ? 0 : decimals)}
            {where(t.value)}
          </li>
        ))}
    </ul>
  );
}
