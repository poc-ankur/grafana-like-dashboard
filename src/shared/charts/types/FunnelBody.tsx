/**
 * Device health funnel — in fleet → reporting → within thresholds →
 * healthy. "In fleet" and "reporting" are scope-wide ground truth, from
 * `freshness.totalCount`/`staleCount`, not the row sample (snapshot queries
 * cap at 200 rows; a 1,200-device fleet must not show a sample's count
 * dressed up as the real one). The last two stages *are* estimated — the
 * sampled rows' own proportion, applied to the reporting count — since a
 * per-device threshold and health breakdown for the full fleet isn't
 * something a single query returns. Labelled "≈" for exactly that reason.
 */

import type { ChartProps } from "./shared";
import { stagger } from "../motion";

interface Stage {
  label: string;
  count: number;
  approx: boolean;
}

export function FunnelBody({ rows, freshness, thresholds }: Pick<ChartProps, "rows" | "freshness" | "thresholds">) {
  if (!freshness || freshness.totalCount === 0) return null;

  const total = freshness.totalCount;
  const reporting = Math.max(total - freshness.staleCount, 0);

  const sample = rows.filter((r) => !r.stale);
  const sampleSize = sample.length;
  const fraction = (count: number) => (sampleSize > 0 ? count / sampleSize : 0);

  const lowestThreshold = thresholds.reduce<number | null>((min, t) => (min === null || t.value < min ? t.value : min), null);
  const withinThresholdsSample = lowestThreshold === null ? sampleSize : sample.filter((r) => r.value < lowestThreshold).length;
  const healthySample = sample.filter((r) => r.health === "live").length;

  const stages: Stage[] = [
    { label: "In fleet", count: total, approx: false },
    { label: "Reporting", count: reporting, approx: false },
    { label: "Within thresholds", count: Math.round(reporting * fraction(withinThresholdsSample)), approx: true },
    { label: "Healthy", count: Math.round(reporting * fraction(healthySample)), approx: true },
  ];
  const max = stages[0]!.count || 1;

  return (
    <ul className="flex h-full flex-col justify-evenly gap-2.5">
      {stages.map((s, i) => {
        const pct = (s.count / max) * 100;
        return (
          <li key={s.label}>
            <div className="flex items-center justify-between text-[12px] text-muted">
              <span>{s.label}</span>
              <span className="tabular-nums text-ink">
                {s.approx ? "≈" : ""}
                {s.count} · {Math.round(pct)}%
              </span>
            </div>
            <div className="mt-1 h-3 overflow-hidden rounded-full bg-grid @min-[480px]:h-5">
              <div className="chart-wipe-x chart-ease-size h-full rounded-full" style={{ ...stagger(i), width: `${pct === 0 ? 0 : Math.max(pct, 1)}%`, background: `var(--color-series-${(i % 4) + 1})` }} />
            </div>
          </li>
        );
      })}
    </ul>
  );
}
