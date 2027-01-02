/**
 * Box plot — p25/median/p75 and whiskers by group (region, model or
 * firmware; health when ungrouped). Stale rows are excluded from every
 * group's distribution — the same rule histogram already follows, and for
 * the same reason: a device that stopped reporting is not a live reading,
 * and letting one old value stretch the scale would misrepresent every
 * other group too.
 */

import type { ChartProps } from "./shared";
import { stagger } from "../motion";
import { formatValue } from "../../time";
import { groupRows, percentile, scaleText } from "./helpers";
import { LimitLegend } from "./LimitLegend";
import { LIMIT_COLOR, limitsInRange } from "./limits";
import { YScale } from "./YScale";

interface Box {
  key: string;
  min: number;
  q1: number;
  median: number;
  q3: number;
  max: number;
  count: number;
}

export function BoxPlotBody({ rows, groupBy, unit, decimals, thresholds = [] }: Pick<ChartProps, "rows" | "groupBy" | "unit" | "decimals"> & Partial<Pick<ChartProps, "thresholds">>) {
  const boxes: Box[] = groupRows(rows.filter((r) => !r.stale), groupBy)
    .map((g) => {
      const values = g.rows.map((r) => r.value).sort((a, b) => a - b);
      if (values.length === 0) return null;
      return {
        key: g.key,
        min: values[0]!,
        q1: percentile(values, 0.25),
        median: percentile(values, 0.5),
        q3: percentile(values, 0.75),
        max: values.at(-1)!,
        count: values.length,
      };
    })
    .filter((b): b is Box => b !== null);

  if (boxes.length === 0) return null;

  const lo = Math.min(...boxes.map((b) => b.min));
  const hi = Math.max(...boxes.map((b) => b.max));
  const span = hi - lo || 1;
  const pad = span * 0.08;
  const yTop = 6;
  const yBottom = 58;
  const toY = (v: number) => yBottom - ((v - (lo - pad)) / (span + 2 * pad)) * (yBottom - yTop);

  const slot = 100 / boxes.length;

  return (
    <div className="flex h-full flex-col @container">
      <div className="flex h-full min-h-[80px] gap-1.5">
      {/* The data's own ends, at the heights they are drawn. */}
      <YScale labels={[{ at: (toY(hi) / 64) * 100, text: scaleText(hi, unit, decimals) }, { at: (toY(lo) / 64) * 100, text: scaleText(lo, unit, decimals) }]} />
      <svg viewBox="0 0 100 64" preserveAspectRatio="none" className="h-full min-h-[80px] w-full flex-1" role="img" aria-label={`Distribution by ${groupBy ?? "health"}, ${boxes.length} groups`}>
        {boxes.map((b, i) => {
          const cx = slot * i + slot / 2;
          const boxWidth = Math.min(slot * 0.5, 14);
          return (
            <g key={b.key} className="chart-grow-mid" style={stagger(i)}>
              <line x1={cx} x2={cx} y1={toY(b.min)} y2={toY(b.max)} stroke="var(--color-muted)" strokeWidth="1" vectorEffect="non-scaling-stroke" />
              <line x1={cx - boxWidth / 4} x2={cx + boxWidth / 4} y1={toY(b.min)} y2={toY(b.min)} stroke="var(--color-muted)" strokeWidth="1" vectorEffect="non-scaling-stroke" />
              <line x1={cx - boxWidth / 4} x2={cx + boxWidth / 4} y1={toY(b.max)} y2={toY(b.max)} stroke="var(--color-muted)" strokeWidth="1" vectorEffect="non-scaling-stroke" />
              <rect
                x={cx - boxWidth / 2}
                y={toY(b.q3)}
                width={boxWidth}
                height={Math.max(toY(b.q1) - toY(b.q3), 1)}
                fill="var(--color-accent-weak)"
                stroke="var(--color-series-1)"
                strokeWidth="1"
                vectorEffect="non-scaling-stroke"
              >
                <title>
                  {b.key}: median {formatValue(b.median, unit, decimals)}, middle half {formatValue(b.q1, unit, decimals)}–
                  {formatValue(b.q3, unit, decimals)}, {b.count} devices
                </title>
              </rect>
              <line
                x1={cx - boxWidth / 2}
                x2={cx + boxWidth / 2}
                y1={toY(b.median)}
                y2={toY(b.median)}
                stroke="var(--color-series-1)"
                strokeWidth="1.6"
                vectorEffect="non-scaling-stroke"
              />
            </g>
          );
        })}
        {limitsInRange(thresholds, { lo, hi }).map((t) => (
          <line key={`${t.level}-${t.value}`} data-limit={t.level} x1={0} x2={100} y1={toY(t.value)} y2={toY(t.value)} stroke={LIMIT_COLOR[t.level]} strokeWidth="1.5" strokeDasharray="4 3" vectorEffect="non-scaling-stroke" />
        ))}
      </svg>
      </div>
      <ul className="mt-1.5 flex justify-around text-[12px] text-muted">
        {boxes.map((b) => (
          <li key={b.key} className="min-w-0 px-0.5 text-center" title={b.key}>
            <span className="block truncate">{b.key}</span>
            <span className="block truncate tabular-nums">median {scaleText(b.median, unit, decimals)}</span>
          </li>
        ))}
      </ul>
      <p className="mt-1 text-[12px] text-muted">box = middle half of devices, line = median, whiskers = lowest to highest</p>
      <LimitLegend thresholds={thresholds} unit={unit} decimals={decimals} range={{ lo, hi }} />
    </div>
  );
}
