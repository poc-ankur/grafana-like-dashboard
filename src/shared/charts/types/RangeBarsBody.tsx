/**
 * Range bars — min/avg/max per bucket. The band comes from two extra
 * queries Panel.tsx issues alongside the main one (see its own comment);
 * while those are still loading, or under device scope where there is only
 * one device's reading to show, this falls back to a plain bar per bucket
 * rather than leaving a blank chart.
 *
 * The worker returns up to ~400 points; drawn one-per-bucket that is a solid
 * smear, not bars. So the series is folded into at most MAX_BUCKETS buckets
 * first — mean of the means, lowest of the mins, highest of the maxes — which
 * keeps every extreme visible while leaving gaps between the bars.
 */

import type { ChartProps } from "./shared";
import { clockHM, formatValue } from "../../time";

export const MAX_BUCKETS = 40;

interface Bucket {
  t: number;
  avg: number;
  min?: number;
  max?: number;
}

export function foldBuckets(
  avg: Array<[number, number]>,
  min: Array<[number, number]> | undefined,
  max: Array<[number, number]> | undefined,
  limit = MAX_BUCKETS,
): Bucket[] {
  const hasBand = min !== undefined && max !== undefined && min.length === avg.length && max.length === avg.length;
  const size = Math.max(Math.ceil(avg.length / limit), 1);
  const out: Bucket[] = [];
  for (let i = 0; i < avg.length; i += size) {
    const idx = Array.from({ length: Math.min(size, avg.length - i) }, (_, k) => i + k);
    const mean = idx.reduce((s, j) => s + avg[j]![1], 0) / idx.length;
    out.push({
      t: avg[i]![0],
      avg: mean,
      min: hasBand ? Math.min(...idx.map((j) => min![j]![1])) : undefined,
      max: hasBand ? Math.max(...idx.map((j) => max![j]![1])) : undefined,
    });
  }
  return out;
}

export function RangeBarsBody({
  series,
  bandMin,
  bandMax,
  unit,
  decimals,
}: Pick<ChartProps, "series" | "bandMin" | "bandMax" | "unit" | "decimals">) {
  const avg = series[0];
  if (!avg || avg.points.length === 0) return null;

  const buckets = foldBuckets(avg.points as Array<[number, number]>, bandMin?.[0]?.points as Array<[number, number]> | undefined, bandMax?.[0]?.points as Array<[number, number]> | undefined);
  const hasBand = buckets[0]?.min !== undefined;

  const allValues = hasBand ? buckets.flatMap((b) => [b.min!, b.max!]) : buckets.map((b) => b.avg);
  const lo = Math.min(...allValues);
  const hi = Math.max(...allValues);
  const span = hi - lo || 1;
  const yTop = 4;
  const yBottom = 60;
  const toY = (v: number) => yBottom - ((v - lo) / span) * (yBottom - yTop);

  const n = buckets.length;
  const slot = 100 / n;
  const color = avg.stale ? "var(--color-stale)" : "var(--color-series-1)";

  return (
    <div className="flex h-full flex-col @container">
      <svg
        viewBox="0 0 100 64"
        preserveAspectRatio="none"
        className="h-full min-h-[90px] w-full"
        role="img"
        aria-label={hasBand ? `Minimum, average and maximum across ${n} buckets` : `Average across ${n} buckets, band not yet available`}
      >
        {buckets.map((b, i) => {
          const cx = slot * i + slot / 2;
          const avgY = toY(b.avg);
          if (hasBand) {
            return (
              <g key={b.t}>
                <line
                  x1={cx}
                  x2={cx}
                  y1={toY(b.min!)}
                  y2={toY(b.max!)}
                  stroke={color}
                  strokeOpacity="0.35"
                  strokeWidth={Math.max(slot * 0.45, 1)}
                  vectorEffect="non-scaling-stroke"
                />
                {/* A zero-length round-capped line, not a circle: under this chart's
                    stretched viewBox a circle becomes an ellipse. */}
                <line x1={cx} x2={cx} y1={avgY} y2={avgY} stroke={color} strokeWidth="5" strokeLinecap="round" vectorEffect="non-scaling-stroke" />
              </g>
            );
          }
          return <rect key={b.t} x={cx - slot * 0.2} y={avgY} width={slot * 0.4} height={Math.max(yBottom - avgY, 0.5)} fill={color} />;
        })}
      </svg>
      <div className="mt-1.5 flex justify-between font-mono text-[11px] text-muted">
        <span>{clockHM(avg.points[0]![0])}</span>
        <span>
          {formatValue(lo, unit, decimals)}–{formatValue(hi, unit, decimals)}
        </span>
        <span>{clockHM(avg.points.at(-1)![0])}</span>
      </div>
    </div>
  );
}
