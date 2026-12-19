/**
 * Calendar dot-matrix — breach density across equal time slices of whatever
 * window is selected. Not a literal 52-week calendar: this reads only the
 * window the scope bar already asked for rather than issuing its own
 * year-long query behind the user's back (every other panel on the page
 * obeys the same range; this one does too). With no thresholds defined for
 * the field, "breach" has no meaning, so it falls back to presence — the
 * same honest fallback uptimeStrip uses.
 */

import type { ChartProps } from "./shared";
import { clockHM } from "../../time";
import { thresholdLevel } from "./helpers";

const CELLS = 48;

export function CalendarBody({ series, thresholds }: Pick<ChartProps, "series" | "thresholds">) {
  const points = series.flatMap((s) => s.points);
  if (points.length === 0) return null;

  const times = points.map((p) => p[0]);
  const tMin = Math.min(...times);
  const tMax = Math.max(...times);
  const span = tMax - tMin || 1;

  const counts = new Array(CELLS).fill(0) as number[];
  const hasThresholds = thresholds.length > 0;
  for (const [t, v] of points) {
    const cell = Math.min(Math.floor(((t - tMin) / span) * CELLS), CELLS - 1);
    const breached = hasThresholds ? thresholdLevel(v, thresholds) !== "ok" : true;
    if (breached) counts[cell] += 1;
  }
  const peak = Math.max(1, ...counts);
  const breachedCells = counts.filter((c) => c > 0).length;

  const colorFor = (count: number) => {
    if (count === 0) return "var(--color-grid)";
    if (!hasThresholds) return "var(--color-ok)";
    const level = count / peak > 0.6 ? "crit" : "warn";
    return level === "crit" ? "var(--color-crit)" : "var(--color-warn)";
  };

  return (
    <div className="flex h-full flex-col justify-center @container">
      <div
        role="img"
        aria-label={
          hasThresholds
            ? `${breachedCells} of ${CELLS} periods had a threshold breach`
            : `${breachedCells} of ${CELLS} periods reported`
        }
        className="grid grid-cols-12 gap-[3px]"
      >
        {counts.map((count, i) => (
          <span
            key={i}
            className="aspect-square rounded-[2px]"
            style={{ background: colorFor(count) }}
            title={count > 0 ? (hasThresholds ? `${count} breach${count === 1 ? "" : "es"}` : "Reported") : "No data"}
          />
        ))}
      </div>
      <div className="mt-1.5 flex justify-between font-mono text-[11px] text-muted">
        <span>{clockHM(tMin)}</span>
        <span>{hasThresholds ? `${breachedCells} periods breached` : `${breachedCells}/${CELLS} reporting`}</span>
        <span>{clockHM(tMax)}</span>
      </div>
    </div>
  );
}
