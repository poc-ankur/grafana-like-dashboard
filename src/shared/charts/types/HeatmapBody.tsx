/**
 * Heatmap — density of readings across time × value buckets, the same shape
 * as the "latency heatmap" reference panels. Built from every series'
 * points, live or stale: a stale series' *past* readings were real when
 * taken, the same way its line is still drawn (dashed) rather than erased —
 * only its current value is what staleness means to not trust.
 */

import type { ChartProps } from "./shared";
import { clockHM, formatValue } from "../../time";
import { scaleText } from "./helpers";
import { YScale } from "./YScale";

const COLS = 24;
const ROWS = 8;

export function HeatmapBody({ series, unit, decimals }: Pick<ChartProps, "series" | "unit" | "decimals">) {
  const points = series.flatMap((s) => s.points);
  if (points.length === 0) return null;

  const times = points.map((p) => p[0]);
  const values = points.map((p) => p[1]);
  const tMin = Math.min(...times);
  const tMax = Math.max(...times);
  const vMin = Math.min(...values);
  const vMax = Math.max(...values);
  const tSpan = tMax - tMin || 1;
  const vSpan = vMax - vMin || 1;

  const grid: number[][] = Array.from({ length: ROWS }, () => new Array(COLS).fill(0) as number[]);
  for (const [t, v] of points) {
    const col = Math.min(Math.floor(((t - tMin) / tSpan) * COLS), COLS - 1);
    // Row 0 is the top of the chart, which should read as the highest value.
    const row = Math.min(Math.floor(((vMax - v) / vSpan) * ROWS), ROWS - 1);
    grid[row]![col] += 1;
  }
  const peak = Math.max(1, ...grid.flat());

  return (
    <div className="flex h-full flex-col justify-end @container">
      <div className="flex h-full min-h-[90px] gap-1.5">
      {/* The top row is the highest value, so the top label is the maximum. */}
      <YScale labels={[{ at: 5, text: scaleText(vMax, unit, decimals) }, { at: 95, text: scaleText(vMin, unit, decimals) }]} />
      <svg
        viewBox={`0 0 ${COLS} ${ROWS}`}
        preserveAspectRatio="none"
        className="h-full min-h-[90px] w-full flex-1"
        role="img"
        aria-label={`Density heatmap of ${points.length} readings, ${formatValue(vMin, unit, decimals)} to ${formatValue(vMax, unit, decimals)}`}
      >
        {grid.map((row, r) =>
          row.map((count, c) =>
            count === 0 ? null : (
              <rect
                key={`${r}-${c}`}
                x={c}
                y={r}
                width={1}
                height={1}
                fill="var(--color-series-1)"
                opacity={Math.max(count / peak, 0.08)}
              >
                <title>
                  {count} reading{count === 1 ? "" : "s"}
                </title>
              </rect>
            ),
          ),
        )}
      </svg>
      </div>
      <div className="mt-1.5 flex justify-between gap-2 text-[12px] text-muted">
        <span>{clockHM(tMin)}</span>
        <span className="truncate">darker = more readings</span>
        <span>{clockHM(tMax)}</span>
      </div>
    </div>
  );
}
