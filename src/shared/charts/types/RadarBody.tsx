/**
 * Radar — the fleet's mean on several fields at once, normalised against
 * each field's own declared range so axes with different units and scales
 * can share one chart honestly. `previousRows` (the window immediately
 * before this one, see Panel.tsx) overlays a second, lighter polygon for
 * comparison when it has loaded; until then this draws one. Needs at least
 * three axes — field plus two of `query.extraFields` — to mean anything as a
 * shape; fewer than that, it says so instead of drawing a line pretending to
 * be a polygon.
 *
 * The drawing is 100 units across at any size, so a fixed label size in those
 * units shrank to 4px in a small panel. Labels are sized from the measured box.
 */

import type { ChartProps } from "./shared";
import { getField } from "../../catalog/streams";
import { formatValue } from "../../time";
import { labelAnchor, labelSize } from "./radarLabels";
import { useElementSize } from "../useElementSize";

const CX = 50;
const CY = 50;
const R = 38;

function averages(rows: ChartProps["rows"], axisKeys: string[]): number[] | null {
  const live = rows.filter((r) => !r.stale);
  if (live.length === 0) return null;
  return axisKeys.map((_, i) => {
    const values = live.map((r) => (i === 0 ? r.value : (r.extraValues?.[i - 1] ?? 0)));
    return values.reduce((sum, v) => sum + v, 0) / values.length;
  });
}

function vertex(fraction: number, i: number, n: number): [number, number] {
  const angle = (Math.PI * 2 * i) / n - Math.PI / 2;
  const rad = Math.min(Math.max(fraction, 0), 1) * R;
  return [CX + Math.cos(angle) * rad, CY + Math.sin(angle) * rad];
}

export function RadarBody({ rows, previousRows, stream, field, extraFields }: Pick<ChartProps, "rows" | "previousRows" | "stream" | "field" | "extraFields">) {
  const { ref, width, height } = useElementSize<HTMLDivElement>();
  const axisKeys = [field, ...extraFields];
  if (axisKeys.length < 3) {
    return (
      <p className="p-2 text-[12px] leading-relaxed text-muted">
        Pick at least two more fields, in the panel editor, for a radar to have enough axes to mean anything.
      </p>
    );
  }

  const current = averages(rows, axisKeys);
  if (!current) return null;
  const previous = previousRows ? averages(previousRows, axisKeys) : null;

  const ranges = axisKeys.map((key) => {
    const f = getField(stream, key);
    return { min: f?.min ?? 0, max: f?.max ?? 100, label: f?.label ?? key, unit: f?.unit };
  });
  const normalise = (values: number[]) => values.map((v, i) => (v - ranges[i]!.min) / (ranges[i]!.max - ranges[i]!.min || 1));

  const n = axisKeys.length;
  const currentFractions = normalise(current);
  const currentPoints = currentFractions.map((f, i) => vertex(f, i, n));
  const previousPoints = previous ? normalise(previous).map((f, i) => vertex(f, i, n)) : null;
  const spokes = Array.from({ length: n }, (_, i) => vertex(1, i, n));
  const labelPoints = Array.from({ length: n }, (_, i) => vertex(1.18, i, n));

  const fontSize = labelSize(width, height);

  return (
    <div className="flex h-full flex-col gap-1.5 @container">
      <div ref={ref} className="flex min-h-[120px] flex-1 items-center justify-center">
      <svg viewBox="0 0 100 100" className="h-full w-full overflow-visible" role="img" aria-label={`${n}-axis radar, ${ranges.map((r) => r.label).join(", ")}`}>
        {[0.33, 0.66, 1].map((f) => (
          <polygon key={f} points={Array.from({ length: n }, (_, i) => vertex(f, i, n).join(",")).join(" ")} fill="none" stroke="var(--color-grid)" strokeWidth="0.5" />
        ))}
        {spokes.map((p, i) => (
          <line key={i} x1={CX} y1={CY} x2={p[0]} y2={p[1]} stroke="var(--color-grid)" strokeWidth="0.5" />
        ))}
        {previousPoints && <polygon points={previousPoints.map((p) => p.join(",")).join(" ")} fill="var(--color-muted)" fillOpacity="0.12" stroke="var(--color-muted)" strokeWidth="0.8" strokeDasharray="2 1.5" />}
        <polygon className="chart-radar" points={currentPoints.map((p) => p.join(",")).join(" ")} fill="var(--color-series-1)" fillOpacity="0.22" stroke="var(--color-series-1)" strokeWidth="1" />
        {labelPoints.map((p, i) => (
          <text
            key={i}
            x={p[0]}
            y={p[1]}
            textAnchor={labelAnchor(p[0], ranges[i]!.label, width, height)}
            dominantBaseline="middle"
            className="fill-muted"
            style={{ fontSize: `${fontSize}px`, fontFamily: "var(--font-sans)" }}
          >
            {ranges[i]!.label}
          </text>
        ))}
      </svg>
      </div>
      {/* The shape alone cannot say what any value is: every axis is scaled to its
          own range, so each is listed with its real value and its place in it. */}
      <ul aria-label="Legend" className="grid shrink-0 grid-cols-1 gap-x-3 gap-y-0 text-[12px] leading-snug text-muted @min-[520px]:grid-cols-2">
        {ranges.map((r, i) => (
          <li key={axisKeys[i]}>
            {r.label} {formatValue(current[i]!, r.unit, 0)} · {Math.round(currentFractions[i]! * 100)}% of range
          </li>
        ))}
        {previousPoints && <li>dashed = previous period</li>}
      </ul>
    </div>
  );
}
