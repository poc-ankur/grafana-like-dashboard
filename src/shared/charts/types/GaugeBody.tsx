/** Gauge — a 240° arc from a field's declared min/max, with threshold ticks. */

import type { ChartProps } from "./shared";
import { lastValue, LEVEL_COLOR, thresholdLevel } from "./helpers";

export function GaugeBody({
  series,
  unit,
  decimals,
  thresholds,
  min,
  max,
}: Pick<ChartProps, "series" | "unit" | "decimals" | "thresholds" | "min" | "max">) {
  const latest = lastValue(series);
  if (!latest) return null;

  // Min / mean / max over the same window the needle reads — computed from the
  // points on screen, never a separate query that could disagree with them.
  const values = (series[0]?.points ?? []).map((p) => p[1]);
  const window =
    values.length >= 2
      ? { min: Math.min(...values), max: Math.max(...values), avg: values.reduce((a, b) => a + b, 0) / values.length }
      : null;

  const span = max - min || 1;
  const frac = Math.min(Math.max((latest.value - min) / span, 0), 1);
  const level = thresholdLevel(latest.value, thresholds);

  // 240-degree arc, opening downwards.
  const start = Math.PI * 0.9;
  const sweep = Math.PI * 1.2;
  const r = 42;
  const pointOn = (f: number) => {
    const a = start + sweep * f;
    return [50 + Math.cos(a) * r, 50 + Math.sin(a) * r] as const;
  };
  const arc = (from: number, to: number) => {
    const [x1, y1] = pointOn(from);
    const [x2, y2] = pointOn(to);
    // large-arc-flag is set by the actual swept angle, not the fraction: the
    // gauge's full sweep is 216°, so a fraction only exceeds 180° past ~0.83.
    const largeArc = (to - from) * sweep > Math.PI ? 1 : 0;
    return `M${x1},${y1} A${r},${r} 0 ${largeArc} 1 ${x2},${y2}`;
  };

  return (
    <div className="flex h-full flex-col items-center justify-center">
      <div className="flex min-h-0 w-full flex-1 items-center justify-center">
      <svg viewBox="0 0 100 70" className="h-full w-full" role="img" aria-label={`${latest.value.toFixed(decimals)} ${unit ?? ""}`}>
        <path d={arc(0, 1)} fill="none" stroke="var(--color-grid)" strokeWidth="8" strokeLinecap="round" />
        {thresholds.map((t) => {
          const f = Math.min(Math.max((t.value - min) / span, 0), 1);
          const [x, y] = pointOn(f);
          return (
            <circle
              key={`${t.level}-${t.value}`}
              cx={x}
              cy={y}
              r="2.6"
              fill={t.level === "crit" ? "var(--color-crit)" : "var(--color-warn)"}
            />
          );
        })}
        <path
          className="chart-sweep"
          pathLength={1}
          d={arc(0, Math.max(frac, 0.001))}
          fill="none"
          stroke={latest.stale ? "var(--color-stale)" : level === "ok" ? "var(--color-series-1)" : level === "warn" ? "var(--color-warn)" : "var(--color-crit)"}
          strokeWidth="8"
          strokeLinecap="round"
        />
      </svg>
      </div>
      <div className="font-mono -mt-3 shrink-0 text-[22px] @min-[320px]:text-[32px] font-semibold tabular-nums" style={{ color: latest.stale ? "var(--color-stale)" : LEVEL_COLOR[level] }}>
        {latest.value.toFixed(decimals)}
        {unit && <span className="ml-0.5 text-[12px] text-muted">{unit}</span>}
      </div>
      <div className="mt-0.5 shrink-0 text-[12px] text-muted">
        scale {min}–{max}
      </div>
      {window && (
        <dl className="mt-3 hidden w-full max-w-[260px] grid-cols-3 gap-2 border-t border-line pt-3 text-center @min-[200px]:grid">
          {(
            [
              ["Min", window.min],
              ["Avg", window.avg],
              ["Max", window.max],
            ] as const
          ).map(([label, v]) => (
            <div key={label}>
              <dd className="font-mono text-[14px] font-semibold tabular-nums text-ink">{v.toFixed(decimals)}</dd>
              <dt className="text-[12px] text-muted">{label}</dt>
            </div>
          ))}
        </dl>
      )}
    </div>
  );
}
