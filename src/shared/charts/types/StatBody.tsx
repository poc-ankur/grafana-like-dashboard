/** Single stat — one number plus a sparkline over the same window. */

import { useId } from "react";
import { Chip } from "../../ui/Chip";
import { Icon } from "../../ui/Icon";
import type { ChartProps } from "./shared";
import { lastValue, LEVEL_COLOR, thresholdLevel } from "./helpers";

export function StatBody({ series, unit, decimals, thresholds }: Pick<ChartProps, "series" | "unit" | "decimals" | "thresholds">) {
  const fillId = useId();
  const latest = lastValue(series);
  if (!latest) return null;

  const points = series[0]!.points;
  const first = points[0]?.[1] ?? latest.value;
  const delta = latest.value - first;
  const level = thresholdLevel(latest.value, thresholds);
  // Rounded as displayed, so a change too small to print gets no arrow.
  const shown = Number(delta.toFixed(decimals)) || 0;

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
        className="stat-value font-mono text-[clamp(26px,5cqw,40px)] leading-none font-semibold tabular-nums"
        style={{ color: latest.stale ? "var(--color-stale)" : LEVEL_COLOR[level] }}
      >
        {latest.value.toFixed(decimals)}
        {unit && <span className="ml-1 text-[0.45em] text-muted">{unit}</span>}
      </div>
      {/* The change, in a neutral tint: a rise is good news for some readings
          and bad for others. Not shown for stale data, which is not changing. */}
      {!latest.stale && (
        <div className="mt-1.5 flex items-center gap-1.5 text-[12px] text-muted">
          <Chip className="font-mono tabular-nums">
            {shown !== 0 && <Icon name={shown > 0 ? "caretUp" : "caretDown"} className="text-[10px]" />}
            {shown > 0 ? "+" : ""}
            {shown.toFixed(decimals)}
          </Chip>
          {/* A narrow tile has no room for the words; they stay for screen readers. */}
          <span className="truncate @max-[200px]:sr-only">over the window</span>
        </div>
      )}
      <svg viewBox="0 0 100 32" preserveAspectRatio="none" className="chart-wipe-x mt-2 min-h-7 w-full flex-1" aria-hidden="true">
        {!latest.stale && points.length > 1 && (
          <>
            <defs>
              <linearGradient id={fillId} x1="0" y1="0" x2="0" y2="1">
                <stop offset="0" style={{ stopColor: "var(--color-series-1)", stopOpacity: 0.22 }} />
                <stop offset="1" style={{ stopColor: "var(--color-series-1)", stopOpacity: 0 }} />
              </linearGradient>
            </defs>
            <path data-area d={`${path} L100,32 L0,32 Z`} fill={`url(#${fillId})`} />
          </>
        )}
        <path data-line d={path} fill="none" stroke={latest.stale ? "var(--color-stale)" : "var(--color-series-1)"} strokeWidth="1.5" vectorEffect="non-scaling-stroke" />
      </svg>
    </div>
  );
}
