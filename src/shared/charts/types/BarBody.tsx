/** Horizontal bar chart — one bar per series, sorted by latest value. */

import type { ChartProps } from "./shared";
import { formatValue } from "../../time";
import { stagger } from "../motion";
import { LEVEL_COLOR, thresholdLevel } from "./helpers";
import { LimitLegend } from "./LimitLegend";
import { LIMIT_COLOR } from "./limits";

export function BarBody({ series, unit, decimals, thresholds }: Pick<ChartProps, "series" | "unit" | "decimals" | "thresholds">) {
  const bars = series
    .map((s) => ({ key: s.key, label: s.label, value: s.points.at(-1)?.[1] ?? 0, stale: s.stale }))
    .sort((a, b) => b.value - a.value);
  if (bars.length === 0) return null;

  const max = Math.max(...bars.map((b) => b.value), ...thresholds.map((t) => t.value)) * 1.08;

  return (
    <div className="flex h-full flex-col @container">
    <ul className="flex min-h-0 flex-1 flex-col justify-center gap-2.5 @min-[480px]:gap-4">
      {bars.map((bar, i) => {
        const level = thresholdLevel(bar.value, thresholds);
        return (
          <li key={bar.key} className="grid grid-cols-[minmax(0,7rem)_1fr_auto] items-center gap-2.5">
            <span className="truncate text-[12px] text-muted">{bar.label}</span>
            <span className="relative h-4 overflow-hidden rounded-full bg-grid @min-[480px]:h-6">
              <span
                className="chart-wipe-x chart-ease-size absolute inset-y-0 left-0 rounded-full"
                style={{
                  ...stagger(i),
                  width: `${(bar.value / max) * 100}%`,
                  background: bar.stale
                    ? "var(--color-stale)"
                    : level === "ok"
                      ? `var(--color-series-${(i % 4) + 1})`
                      : level === "warn"
                        ? "var(--color-warn)"
                        : "var(--color-crit)",
                }}
              />
              {thresholds.map((t) => (
                <span
                  key={`${t.level}-${t.value}`}
                  aria-hidden="true"
                  className="absolute inset-y-0 w-0.5"
                  style={{
                    left: `${(t.value / max) * 100}%`,
                    background: LIMIT_COLOR[t.level],
                  }}
                />
              ))}
            </span>
            <span className="text-[12px] tabular-nums" style={{ color: LEVEL_COLOR[level] }}>
              {formatValue(bar.value, unit, decimals)}
            </span>
          </li>
        );
      })}
    </ul>
    {/* The thin lines across the bars: said in words, with their values. */}
    <LimitLegend thresholds={thresholds} unit={unit} decimals={decimals} />
    </div>
  );
}
