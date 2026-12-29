/**
 * Treemap — share of a summed value by region,
 * model or firmware, area-proportional via a slice-and-dice layout (see
 * layoutTreemap in ./helpers). Stale readings are left out of the sum. The
 * caption says "sampled" only when the rows do not cover the whole fleet.
 */

import type { ChartProps } from "./shared";
import { stagger } from "../motion";
import { formatValue } from "../../time";
import { groupRows, layoutTreemap } from "./helpers";

/** Strongest for the largest share. All three keep ink text readable. */
const RAMP = ["--color-ramp-3", "--color-ramp-2", "--color-ramp-1"];

export function TreemapBody({ rows, groupBy, unit, decimals, freshness }: Pick<ChartProps, "rows" | "groupBy" | "unit" | "decimals"> & Partial<Pick<ChartProps, "freshness">>) {
  const groups = groupRows(rows.filter((r) => !r.stale), groupBy)
    .map((g) => ({ key: g.key, value: g.rows.reduce((sum, r) => sum + r.value, 0), count: g.rows.length }))
    .filter((g) => g.value > 0)
    .sort((a, b) => b.value - a.value);

  if (groups.length === 0) return null;

  const rects = layoutTreemap(groups, 0, 0, 100, 60);
  const total = groups.reduce((sum, g) => sum + g.value, 0);
  const sampleSize = groups.reduce((sum, g) => sum + g.count, 0);

  const sampled = freshness === undefined || freshness.totalCount > rows.length;

  return (
    <div className="flex h-full flex-col @container">
      <svg
        viewBox="0 0 100 60"
        preserveAspectRatio="none"
        className="h-full min-h-[90px] w-full"
        role="img"
        aria-label={`Share of ${formatValue(total, unit, decimals)} by ${groupBy ?? "health"}, ${groups.length} groups`}
      >
        {rects.map((r, i) => (
          <g key={r.key} className="chart-pop" style={stagger(i)}>
            <rect
              x={r.x}
              y={r.y}
              width={Math.max(r.w - 0.4, 0)}
              height={Math.max(r.h - 0.4, 0)}
              rx={0.8}
              fill={`var(${RAMP[i % RAMP.length]})`}
            >
              <title>
                {r.key}: {formatValue(r.value, unit, decimals)} ({Math.round((r.value / total) * 100)}%)
              </title>
            </rect>
            {r.w > 14 && r.h > 8 && (
              <text x={r.x + 1.5} y={r.y + 5} className="fill-ink" style={{ font: "3px var(--font-sans)" }}>
                {r.key}
              </text>
            )}
          </g>
        ))}
      </svg>
      <p className="mt-1.5 text-[12px] text-muted">
        {formatValue(total, unit, decimals)} across {sampleSize.toLocaleString()} {sampled ? "sampled " : ""}device{sampleSize === 1 ? "" : "s"}
      </p>
    </div>
  );
}
