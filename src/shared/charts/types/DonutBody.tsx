/**
 * Donut — categorical share of devices. Grouped by region, model or firmware
 * when the panel asks for it; otherwise by health, which is always present
 * and is the one grouping that must never quietly drop a state — a "stale"
 * or "dead" slice is exactly the thing this chart exists to make visible,
 * not something to filter out for a tidier circle.
 */

import type { ChartProps } from "./shared";
import { formatValue } from "../../time";
import { groupRows, HEALTH_COLOR } from "./helpers";

const SERIES_TOKENS = ["--color-series-1", "--color-series-2", "--color-series-3", "--color-series-4"];

const R = 40;
const CIRCUMFERENCE = 2 * Math.PI * R;
const MAX_SLICES = 8;

export function DonutBody({ rows, groupBy, freshness }: Pick<ChartProps, "rows" | "groupBy" | "freshness">) {
  const byHealth = groupBy !== "region" && groupBy !== "model" && groupBy !== "firmware" && groupBy !== "cohort";
  const grouped = groupRows(rows, groupBy)
    .map((g) => ({ key: g.key, count: g.rows.length }))
    .sort((a, b) => b.count - a.count);

  const groups =
    grouped.length > MAX_SLICES
      ? [
          ...grouped.slice(0, MAX_SLICES - 1),
          { key: "other", count: grouped.slice(MAX_SLICES - 1).reduce((sum, g) => sum + g.count, 0) },
        ]
      : grouped;

  const total = groups.reduce((sum, g) => sum + g.count, 0);
  if (total === 0) return null;

  // Snapshot queries return a capped sample of the fleet. When the ring is only
  // that sample, it says so: it used to read "200 devices" for a fleet of 1,200.
  const fleet = freshness?.totalCount;
  const sampled = fleet !== undefined && fleet > total;

  const { arcs } = groups.reduce<{ offset: number; arcs: Array<{ key: string; count: number; dashArray: string; dashOffset: number; color: string }> }>(
    (acc, g, i) => {
      const length = (g.count / total) * CIRCUMFERENCE;
      acc.arcs.push({
        key: g.key,
        count: g.count,
        dashArray: `${length} ${CIRCUMFERENCE - length}`,
        dashOffset: -acc.offset,
        color: byHealth ? (HEALTH_COLOR[g.key] ?? "var(--color-grid)") : `var(${SERIES_TOKENS[i % 4]})`,
      });
      return { offset: acc.offset + length, arcs: acc.arcs };
    },
    { offset: 0, arcs: [] },
  );

  return (
    <div className="flex h-full flex-col items-center gap-3 @container">
      {/* Takes whatever height the legend leaves and scales to fit it (a square
          drawing, so it never stretches) — a fixed 160px max left a small ring
          floating in an expanded panel. */}
      <div className="flex min-h-0 w-full flex-1 items-center justify-center">
      <svg viewBox="0 0 100 100" className="h-full w-full" role="img" aria-label={sampled ? `${total} of ${fleet!.toLocaleString()} devices by ${byHealth ? "health" : groupBy} (a sample)` : `${total} devices by ${byHealth ? "health" : groupBy}`}>
        <circle cx="50" cy="50" r={R} fill="none" stroke="var(--color-grid)" strokeWidth="14" />
        {arcs.map((a) => (
          <circle
            key={a.key}
            className="chart-arc"
            cx="50"
            cy="50"
            r={R}
            fill="none"
            stroke={a.color}
            strokeWidth="14"
            strokeDasharray={a.dashArray}
            strokeDashoffset={a.dashOffset}
            transform="rotate(-90 50 50)"
          />
        ))}
        <text x="50" y="47" textAnchor="middle" className="fill-ink" style={{ font: "600 15px var(--font-mono)" }}>
          {total}
        </text>
        <text x="50" y="61" textAnchor="middle" className="fill-muted" style={{ font: "10px var(--font-sans)" }}>
          {sampled ? "sampled" : "devices"}
        </text>
      </svg>
      </div>
      <ul className="grid w-full shrink-0 grid-cols-[repeat(auto-fill,minmax(6.5rem,1fr))] gap-x-3.5 gap-y-1.5 text-[12px] text-muted">
        {arcs.map((a) => (
          <li key={a.key}>
            <span className="flex items-center gap-1.5">
              <span aria-hidden="true" className="inline-block h-2 w-2 shrink-0 rounded-full" style={{ background: a.color }} />
              <span className="truncate">{a.key} · {formatValue((a.count / total) * 100, "%", 0)}</span>
            </span>
            {/* The legend doubles as a small bar of the same share. */}
            <span aria-hidden="true" className="mt-1 block h-1 overflow-hidden rounded-full bg-grid">
              <span data-share className="chart-wipe-x chart-ease-size block h-full rounded-full" style={{ width: `${(a.count / total) * 100}%`, background: a.color }} />
            </span>
          </li>
        ))}
      </ul>
      {sampled && <p className="w-full shrink-0 text-[12px] text-muted">Sample of {total} of {fleet!.toLocaleString()} devices</p>}
    </div>
  );
}
