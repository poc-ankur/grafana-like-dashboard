/**
 * Bubble scatter — two fields plotted against each other, one point per
 * device, coloured by health. The one visualization in the registry that
 * genuinely needs a second field (ADR 0002's additive `query.extraFields`);
 * stale rows are excluded the same way every other grouped snapshot type
 * excludes them, since a stale reading's position would describe where a
 * device was, not where it is.
 *
 * A panel's limits are for its first field, so they are lines across X only.
 */

import type { ChartProps } from "./shared";
import { getField } from "../../catalog/streams";
import { formatValue } from "../../time";
import { HEALTH_COLOR } from "./helpers";
import { HealthLegend } from "./HealthLegend";
import { LimitLegend } from "./LimitLegend";
import { LIMIT_COLOR, limitsInRange } from "./limits";
import { unitsHigh, useElementSize } from "../useElementSize";

export function BubbleScatterBody({ rows, stream, field, extraFields, decimals, thresholds = [] }: Pick<ChartProps, "rows" | "stream" | "field" | "extraFields" | "decimals"> & Partial<Pick<ChartProps, "thresholds">>) {
  const { ref, width, height } = useElementSize<HTMLDivElement>();
  const H = unitsHigh(width, height);
  const yKey = extraFields[0];
  if (!yKey) {
    return <p className="p-2 text-[12px] leading-relaxed text-muted">Pick a second field, in the panel editor, to compare against.</p>;
  }

  const points = rows
    .filter((r) => !r.stale && r.extraValues?.[0] !== undefined)
    .map((r) => ({ id: r.deviceId, x: r.value, y: r.extraValues![0]!, health: r.health }));
  if (points.length === 0) return null;

  const xField = getField(stream, field);
  const yField = getField(stream, yKey);
  const xs = points.map((p) => p.x);
  const ys = points.map((p) => p.y);
  const xMin = Math.min(...xs);
  const xMax = Math.max(...xs);
  const yMin = Math.min(...ys);
  const yMax = Math.max(...ys);
  const xSpan = xMax - xMin || 1;
  const ySpan = yMax - yMin || 1;

  const toX = (x: number) => 4 + ((x - xMin) / xSpan) * 92;
  const toY = (y: number) => H - 6 - ((y - yMin) / ySpan) * (H - 10);

  return (
    <div className="flex h-full flex-col @container">
      {/* The drawing area is sized to the box it is measured in, so a point is
          round at any panel shape (preserveAspectRatio="none" made ellipses). */}
      <div ref={ref} className="min-h-[110px] flex-1">
      <svg
        viewBox={`0 0 100 ${H}`}
        className="chart-fade h-full w-full"
        role="img"
        aria-label={`${points.length} devices, ${xField?.label ?? field} against ${yField?.label ?? yKey}`}
      >
        {limitsInRange(thresholds, { lo: xMin, hi: xMax }).map((t) => (
          <line key={`${t.level}-${t.value}`} data-limit={t.level} x1={toX(t.value)} x2={toX(t.value)} y1={0} y2={H} stroke={LIMIT_COLOR[t.level]} strokeWidth="1.5" strokeDasharray="4 3" vectorEffect="non-scaling-stroke" />
        ))}
        {points.map((p) => (
          <circle key={p.id} cx={toX(p.x)} cy={toY(p.y)} r="1.6" fill={HEALTH_COLOR[p.health] ?? "var(--color-series-1)"} fillOpacity="0.75">
            <title>
              {p.id}: {formatValue(p.x, xField?.unit, decimals)}, {formatValue(p.y, yField?.unit, decimals)}
            </title>
          </circle>
        ))}
      </svg>
      </div>
      <div className="mt-1.5 flex items-center justify-between gap-2 text-[12px] text-muted">
        <span className="truncate">
          {xField?.label ?? field} → {formatValue(xMin, undefined, decimals)} to {formatValue(xMax, xField?.unit, decimals)}
        </span>
        <span className="truncate">
          ↑ {yField?.label ?? yKey} {formatValue(yMin, undefined, decimals)} to {formatValue(yMax, yField?.unit, decimals)}
        </span>
      </div>
      <div className="mt-0.5">
        <HealthLegend rows={points} />
      </div>
      <LimitLegend thresholds={thresholds} unit={xField?.unit} decimals={decimals} range={{ lo: xMin, hi: xMax }} label="Limits" />
    </div>
  );
}
