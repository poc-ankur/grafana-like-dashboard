/**
 * Radar — the fleet's mean on several fields at once, normalised against
 * each field's own declared range so axes with different units and scales
 * can share one chart honestly. `previousRows` (the window immediately
 * before this one, see Panel.tsx) overlays a second, lighter polygon for
 * comparison when it has loaded; until then this draws one. Needs at least
 * three axes — field plus two of `query.extraFields` — to mean anything as a
 * shape; fewer than that, it says so instead of drawing a line pretending to
 * be a polygon.
 */

import type { ChartProps } from "./shared";
import { getField } from "../../catalog/streams";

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
    return { min: f?.min ?? 0, max: f?.max ?? 100, label: f?.label ?? key };
  });
  const normalise = (values: number[]) => values.map((v, i) => (v - ranges[i]!.min) / (ranges[i]!.max - ranges[i]!.min || 1));

  const n = axisKeys.length;
  const currentPoints = normalise(current).map((f, i) => vertex(f, i, n));
  const previousPoints = previous ? normalise(previous).map((f, i) => vertex(f, i, n)) : null;
  const spokes = Array.from({ length: n }, (_, i) => vertex(1, i, n));
  const labelPoints = Array.from({ length: n }, (_, i) => vertex(1.18, i, n));

  return (
    <div className="flex h-full items-center justify-center @container">
      <svg viewBox="0 0 100 100" className="h-full max-h-[200px] w-full" role="img" aria-label={`${n}-axis radar, ${ranges.map((r) => r.label).join(", ")}`}>
        {[0.33, 0.66, 1].map((f) => (
          <polygon key={f} points={Array.from({ length: n }, (_, i) => vertex(f, i, n).join(",")).join(" ")} fill="none" stroke="var(--color-grid)" strokeWidth="0.5" />
        ))}
        {spokes.map((p, i) => (
          <line key={i} x1={CX} y1={CY} x2={p[0]} y2={p[1]} stroke="var(--color-grid)" strokeWidth="0.5" />
        ))}
        {previousPoints && <polygon points={previousPoints.map((p) => p.join(",")).join(" ")} fill="var(--color-muted)" fillOpacity="0.12" stroke="var(--color-muted)" strokeWidth="0.8" strokeDasharray="2 1.5" />}
        <polygon points={currentPoints.map((p) => p.join(",")).join(" ")} fill="var(--color-series-1)" fillOpacity="0.22" stroke="var(--color-series-1)" strokeWidth="1" />
        {labelPoints.map((p, i) => (
          <text
            key={i}
            x={p[0]}
            y={p[1]}
            textAnchor="middle"
            dominantBaseline="middle"
            className="fill-muted"
            style={{ font: "3.4px var(--font-sans)" }}
          >
            {ranges[i]!.label}
          </text>
        ))}
      </svg>
    </div>
  );
}
