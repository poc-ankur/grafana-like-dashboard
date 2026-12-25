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
import { foldBuckets } from "./foldBuckets";
import { scaleText } from "./helpers";
import { YScale } from "./YScale";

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
  // A band is read by where its ends sit, so it floats on the data's own range.
  // Plain bars are read by their LENGTH, so they start at zero: scaled from the
  // smallest value, 2.7 against 3.1 drew as a bar shrinking to nothing.
  const lo = hasBand ? Math.min(...allValues) : Math.min(0, ...allValues);
  const hi = hasBand ? Math.max(...allValues) : Math.max(0, ...allValues);
  const span = hi - lo || 1;
  const yTop = 4;
  const yBottom = 60;
  const toY = (v: number) => yBottom - ((v - lo) / span) * (yBottom - yTop);
  const baseline = toY(Math.max(lo, Math.min(hi, 0)));

  const n = buckets.length;
  const slot = 100 / n;
  const color = avg.stale ? "var(--color-stale)" : "var(--color-series-1)";

  const scale = [
    { at: (toY(hi) / 64) * 100, text: scaleText(hi, unit, decimals) },
    { at: (toY(lo) / 64) * 100, text: scaleText(lo, unit, decimals) },
  ];

  return (
    <div className="flex h-full flex-col @container">
      <div className="flex min-h-[90px] flex-1 gap-1.5">
      <YScale labels={scale} />
      <svg
        viewBox="0 0 100 64"
        preserveAspectRatio="none"
        className="chart-wipe-x h-full min-h-[90px] w-full flex-1"
        role="img"
        aria-label={hasBand ? `Minimum, average and maximum across ${n} buckets, from ${formatValue(lo, unit, decimals)} to ${formatValue(hi, unit, decimals)}` : `Average across ${n} buckets, from zero to ${formatValue(hi, unit, decimals)}; band not yet available`}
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
          // From the zero line up (or down, for a negative value).
          const height = b.avg === 0 ? 0 : Math.max(Math.abs(baseline - avgY), 0.5);
          return <rect key={b.t} x={cx - slot * 0.2} y={Math.min(avgY, baseline)} width={slot * 0.4} height={height} rx={Math.min(slot * 0.2, 1)} ry={Math.min(height / 2, 1.5)} fill={color} />;
        })}
      </svg>
      </div>
      <div className="mt-1.5 flex justify-between gap-2 text-[12px] text-muted">
        <span>{clockHM(avg.points[0]![0])}</span>
        {/* What the marks are, in words: the picture alone does not say. */}
        <span className="truncate">{hasBand ? "dot = average, line = min to max" : "average per bucket, from zero"}</span>
        <span>{clockHM(avg.points.at(-1)![0])}</span>
      </div>
    </div>
  );
}
