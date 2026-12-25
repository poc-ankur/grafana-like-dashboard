/**
 * Calendar dot-matrix — how often, and how badly, a field crossed its limits
 * across equal slices of whatever window is selected. Not a literal calendar of
 * days: it reads only the window the scope bar already asked for rather than
 * issuing its own year-long query behind the user's back (every other panel on
 * the page obeys the same range; this one does too).
 *
 * Each square is one slice, read left to right and top to bottom, oldest first.
 * Its colour is the WORST level reached in that slice: amber for a warning,
 * red for a critical. It used to be how crowded a slice was relative to the
 * busiest one, which painted a slice full of warning-level readings red though
 * nothing had reached the critical line, so red overstated the problem.
 *
 * The grid fills the panel instead of forcing square cells: forced squares made
 * four rows taller than the panel at ordinary widths, clipping the top row and
 * the caption. A legend says what a square is and what each colour means, using
 * the field's real limits. With no limits defined, "breach" has no meaning, so
 * it falls back to presence — the same honest fallback uptimeStrip uses.
 */

import type { ChartProps } from "./shared";
import { clockHM, formatValue } from "../../time";
import { thresholdLevel } from "./helpers";

const CELLS = 48;

type Level = "none" | "warn" | "crit";
const RANK: Record<Level, number> = { none: 0, warn: 1, crit: 2 };

/** How long one square is, in the unit that reads best: "7.5 min", "3.5 h". */
function sliceLength(ms: number): string {
  const minutes = ms / 60_000;
  if (minutes < 90) return `${+minutes.toFixed(1)} min`;
  const hours = minutes / 60;
  if (hours < 48) return `${+hours.toFixed(1)} h`;
  return `${+(hours / 24).toFixed(1)} days`;
}

export function CalendarBody({
  series,
  thresholds,
  unit,
  decimals = 0,
}: Pick<ChartProps, "series" | "thresholds"> & Partial<Pick<ChartProps, "unit" | "decimals">>) {
  const points = series.flatMap((s) => s.points);
  if (points.length === 0) return null;

  const times = points.map((p) => p[0]);
  const tMin = Math.min(...times);
  const tMax = Math.max(...times);
  const span = tMax - tMin || 1;

  const counts = new Array(CELLS).fill(0) as number[];
  const worst = new Array<Level>(CELLS).fill("none");
  const hasThresholds = thresholds.length > 0;
  for (const [t, v] of points) {
    const cell = Math.min(Math.floor(((t - tMin) / span) * CELLS), CELLS - 1);
    const level = hasThresholds ? thresholdLevel(v, thresholds) : "ok";
    if (level === "ok" && hasThresholds) continue;
    counts[cell] += 1;
    if ((level === "warn" || level === "crit") && RANK[level] > RANK[worst[cell]!]) worst[cell] = level;
  }
  const breachedCells = counts.filter((c) => c > 0).length;

  const colorFor = (i: number) => {
    if (counts[i] === 0) return "var(--color-grid)";
    if (!hasThresholds) return "var(--color-ok)";
    return worst[i] === "crit" ? "var(--color-crit)" : "var(--color-warn)";
  };

  const titleFor = (i: number) => {
    const count = counts[i]!;
    if (count === 0) return hasThresholds ? "No breaches" : "No data";
    if (!hasThresholds) return "Reported";
    return `${count} reading${count === 1 ? "" : "s"} over a limit, worst: ${worst[i] === "crit" ? "critical" : "warning"}`;
  };

  // Limits in ascending order, each with the colour of the level it triggers.
  const limits = [...thresholds].sort((a, b) => a.value - b.value);

  return (
    <div className="flex h-full min-h-0 flex-col gap-1.5 @container">
      <div
        role="img"
        aria-label={
          hasThresholds
            ? `${breachedCells} of ${CELLS} periods had a threshold breach`
            : `${breachedCells} of ${CELLS} periods reported`
        }
        // Fills whatever height the panel has left, in four equal rows.
        className="chart-wipe-x grid min-h-[3rem] flex-1 grid-cols-12 grid-rows-4 gap-[3px]"
      >
        {counts.map((_, i) => (
          <span
            key={i}
            data-level={counts[i] === 0 ? "none" : !hasThresholds ? "ok" : worst[i]}
            className="rounded-[2px]"
            style={{ background: colorFor(i) }}
            title={titleFor(i)}
          />
        ))}
      </div>

      <div className="flex justify-between text-[12px] text-muted">
        <span>{clockHM(tMin)}</span>
        <span>{hasThresholds ? `${breachedCells} periods breached` : `${breachedCells}/${CELLS} reporting`}</span>
        <span>{clockHM(tMax)}</span>
      </div>

      {/* Words beside every colour: the squares alone said nothing about what
          they were, how long a slice is, or where the limits are. */}
      <ul aria-label="Legend" className="flex flex-wrap items-center gap-x-3 gap-y-0.5 text-[12px] text-muted">
        <li>Each square is about {sliceLength(span / CELLS)}</li>
        {hasThresholds ? (
          <>
            {limits.map((t) => (
              <li key={`${t.level}-${t.value}`} className="flex items-center gap-1">
                <i aria-hidden="true" className="inline-block h-2.5 w-2.5 rounded-[2px]" style={{ background: t.level === "crit" ? "var(--color-crit)" : "var(--color-warn)" }} />
                over {formatValue(t.value, unit, Number.isInteger(t.value) ? 0 : decimals)}
              </li>
            ))}
            <li className="flex items-center gap-1">
              <i aria-hidden="true" className="inline-block h-2.5 w-2.5 rounded-[2px]" style={{ background: "var(--color-grid)" }} />
              none
            </li>
          </>
        ) : (
          <>
            <li className="flex items-center gap-1">
              <i aria-hidden="true" className="inline-block h-2.5 w-2.5 rounded-[2px]" style={{ background: "var(--color-ok)" }} />
              reported
            </li>
            <li className="flex items-center gap-1">
              <i aria-hidden="true" className="inline-block h-2.5 w-2.5 rounded-[2px]" style={{ background: "var(--color-grid)" }} />
              no data
            </li>
          </>
        )}
      </ul>
    </div>
  );
}
