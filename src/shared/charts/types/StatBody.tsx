/** Single stat — one number plus a sparkline over the same window. */

import type { ChartProps } from "./shared";
import { lastValue, LEVEL_COLOR, thresholdLevel } from "./helpers";

export function StatBody({ series, unit, decimals, thresholds }: Pick<ChartProps, "series" | "unit" | "decimals" | "thresholds">) {
  const latest = lastValue(series);
  if (!latest) return null;

  const points = series[0]!.points;
  const first = points[0]?.[1] ?? latest.value;
  const delta = latest.value - first;
  const level = thresholdLevel(latest.value, thresholds);

  // Sparkline over the same window, so the number has a shape behind it.
  const values = points.map((p) => p[1]);
  const lo = Math.min(...values);
  const hi = Math.max(...values);
  const span = hi - lo || 1;
  const path = points
    .map((p, i) => `${i === 0 ? "M" : "L"}${(i / Math.max(points.length - 1, 1)) * 100},${28 - ((p[1] - lo) / span) * 24}`)
    .join(" ");

  return (
    <div className="flex h-full min-h-0 flex-col justify-center overflow-hidden">
      <div
        className="font-mono text-[clamp(26px,5cqw,40px)] leading-none font-medium tabular-nums"
        style={{ color: latest.stale ? "var(--color-stale)" : LEVEL_COLOR[level] }}
      >
        {latest.value.toFixed(decimals)}
        {unit && <span className="ml-1 text-[0.45em] text-muted">{unit}</span>}
      </div>
      <div className="mt-1.5 font-mono text-[12px] text-muted">
        {delta >= 0 ? "+" : ""}
        {delta.toFixed(decimals)} over the window
      </div>
      <svg viewBox="0 0 100 32" preserveAspectRatio="none" className="mt-2 min-h-7 w-full flex-1" aria-hidden="true">
        <path d={path} fill="none" stroke={latest.stale ? "var(--color-stale)" : "var(--color-series-1)"} strokeWidth="1.5" vectorEffect="non-scaling-stroke" />
      </svg>
    </div>
  );
}
