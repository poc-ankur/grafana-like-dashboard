/**
 * Energy bridge — previous period's total, bridged by each group's change,
 * to this period's total. `previousRows` is a second query Panel.tsx issues
 * for this viz only, shifted back by one window's span (see its own
 * comment); while that is still loading this shows only the current total,
 * never a half-built bridge. Colour marks direction (up/down since last
 * period), not good or worse — more energy delivered isn't inherently
 * either.
 */

import type { ChartProps } from "./shared";
import { stagger } from "../motion";
import { formatValue } from "../../time";
import { groupRows } from "./helpers";

interface Step {
  label: string;
  base: number;
  height: number;
  kind: "start" | "end" | "delta";
  displayValue: number;
}

function totalsByGroup(rows: ChartProps["rows"], groupBy?: string | null): Map<string, number> {
  const out = new Map<string, number>();
  for (const g of groupRows(rows.filter((r) => !r.stale), groupBy)) {
    out.set(
      g.key,
      g.rows.reduce((sum, r) => sum + r.value, 0),
    );
  }
  return out;
}

export function EnergyBridgeBody({ rows, previousRows, groupBy, unit, decimals }: Pick<ChartProps, "rows" | "previousRows" | "groupBy" | "unit" | "decimals">) {
  const current = totalsByGroup(rows, groupBy);
  const endTotal = [...current.values()].reduce((sum, v) => sum + v, 0);

  if (!previousRows) {
    if (endTotal === 0) return null;
    return (
      <div className="flex h-full flex-col items-center justify-center gap-1">
        <p className="text-[20px] font-medium text-ink">{formatValue(endTotal, unit, decimals)}</p>
        <p className="text-[12px] text-muted">this period · comparison loading</p>
      </div>
    );
  }

  const previous = totalsByGroup(previousRows, groupBy);
  const startTotal = [...previous.values()].reduce((sum, v) => sum + v, 0);
  if (startTotal === 0 && endTotal === 0) return null;

  const keys = [...new Set([...previous.keys(), ...current.keys()])];
  const deltas = keys
    .map((key) => ({ key, delta: (current.get(key) ?? 0) - (previous.get(key) ?? 0) }))
    .filter((d) => d.delta !== 0)
    .sort((a, b) => Math.abs(b.delta) - Math.abs(a.delta));

  let running = startTotal;
  const steps: Step[] = [{ label: "Previous", base: 0, height: startTotal, kind: "start", displayValue: startTotal }];
  for (const d of deltas) {
    const base = Math.min(running, running + d.delta);
    steps.push({ label: d.key, base, height: Math.abs(d.delta), kind: "delta", displayValue: d.delta });
    running += d.delta;
  }
  steps.push({ label: "Current", base: 0, height: endTotal, kind: "end", displayValue: endTotal });

  const maxVal = Math.max(1, ...steps.map((s) => s.base + s.height));
  const slot = 100 / steps.length;
  const yBottom = 58;
  const toH = (v: number) => (v / maxVal) * yBottom;

  const colorFor = (s: Step) => {
    if (s.kind === "start" || s.kind === "end") return "var(--color-series-1)";
    return s.displayValue >= 0 ? "var(--color-ok)" : "var(--color-crit)";
  };

  return (
    <div className="flex h-full flex-col @container">
      <svg
        viewBox="0 0 100 64"
        preserveAspectRatio="none"
        className="h-full min-h-[100px] w-full"
        role="img"
        aria-label={`From ${formatValue(startTotal, unit, decimals)} to ${formatValue(endTotal, unit, decimals)}, ${deltas.length} changes`}
      >
        {steps.map((s, i) => {
          const x = slot * i + slot * 0.15;
          const w = slot * 0.7;
          const barH = Math.max(toH(s.height), 0.6);
          const y = yBottom - toH(s.base) - barH;
          return (
            <g key={s.label} className="chart-grow-up" style={stagger(i)}>
              <rect x={x} y={y} width={w} height={barH} fill={colorFor(s)}>
                <title>
                  {s.label}: {s.kind === "delta" && s.displayValue >= 0 ? "+" : ""}
                  {formatValue(s.displayValue, unit, decimals)}
                </title>
              </rect>
            </g>
          );
        })}
      </svg>
      <ul className="mt-1.5 flex justify-around text-[12px] text-muted">
        {steps.map((s) => (
          <li key={s.label} className="min-w-0 flex-1 px-0.5 text-center" title={`${s.label}: ${s.kind === "delta" && s.displayValue >= 0 ? "+" : ""}${formatValue(s.displayValue, unit, decimals)}`}>
            <span className="block truncate">{s.label}</span>
            {/* The bars alone showed that something changed, never by how much. */}
            <span className="block truncate tabular-nums text-ink">
              {s.kind === "delta" && s.displayValue >= 0 ? "+" : ""}
              {formatValue(s.displayValue, unit, decimals)}
            </span>
          </li>
        ))}
      </ul>
    </div>
  );
}
