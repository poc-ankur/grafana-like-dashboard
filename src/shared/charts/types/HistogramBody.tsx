/** Distribution of the latest reading across devices. Stale rows are excluded
 *  from the bins — PanelShell's own footer badge is what labels how many, the
 *  same way it does for every other snapshot type, so this never needs to
 *  repeat that count itself. */

import type { ChartProps } from "./shared";
import { stagger } from "../motion";
import { formatValue } from "../../time";
import { LimitLegend } from "./LimitLegend";
import { LIMIT_COLOR, limitsInRange } from "./limits";
import { YScale } from "./YScale";

export function HistogramBody({ rows, unit, decimals, freshness, thresholds = [] }: Pick<ChartProps, "rows" | "unit" | "decimals" | "freshness"> & Partial<Pick<ChartProps, "thresholds">>) {
  const live = rows.filter((r) => !r.stale);
  if (live.length === 0) return null;

  const values = live.map((r) => r.value);
  const lo = Math.min(...values);
  const hi = Math.max(...values);
  const binCount = Math.min(14, Math.max(5, Math.round(Math.sqrt(values.length))));
  const width = (hi - lo) / binCount || 1;

  const bins = new Array(binCount).fill(0) as number[];
  for (const v of values) {
    const i = Math.min(Math.floor((v - lo) / width), binCount - 1);
    bins[i] = (bins[i] ?? 0) + 1;
  }
  const peak = Math.max(...bins);
  // The rows are a capped sample of the fleet; when that is all they are, say so.
  const fleet = freshness?.totalCount;
  const sampled = fleet !== undefined && fleet > rows.length;

  return (
    <div className="flex h-full flex-col justify-end">
      <div className="flex h-full min-h-[90px] gap-1.5">
      <YScale labels={[{ at: 4, text: String(peak) }, { at: 96, text: "0" }]} />
      <div className="relative flex h-full min-h-[90px] flex-1 items-end gap-[2px]">
        {bins.map((count, i) => (
          <div
            key={i}
            className="relative h-full flex-1 overflow-hidden rounded-t-md bg-grid/60"
            title={`${count} devices · ${formatValue(lo + i * width, unit, decimals)}–${formatValue(lo + (i + 1) * width, unit, decimals)}`}
          >
            {/* An empty band draws no stub: zero has to look like zero. */}
            <div data-bar className="chart-wipe-up chart-ease-size absolute inset-x-0 bottom-0 rounded-t-md bg-[var(--color-series-1)]" style={{ ...stagger(i), height: `${count === 0 ? 0 : Math.max((count / peak) * 100, 1.5)}%` }} />
          </div>
        ))}
        {limitsInRange(thresholds, { lo, hi }).map((t) => (
          <span
            key={`${t.level}-${t.value}`}
            data-limit={t.level}
            aria-hidden="true"
            className="absolute inset-y-0 w-0.5 -translate-x-1/2"
            style={{ left: `${((t.value - lo) / (width * binCount)) * 100}%`, background: LIMIT_COLOR[t.level] }}
          />
        ))}
      </div>
      </div>
      <div className="mt-1.5 flex justify-between gap-2 text-[12px] text-muted">
        <span>{formatValue(lo, unit, decimals)}</span>
        <span className="truncate">{sampled ? `${live.length} live, sample of ${fleet!.toLocaleString()}` : `${live.length} live devices`}</span>
        <span>{formatValue(hi, unit, decimals)}</span>
      </div>
      <p className="mt-0.5 text-[12px] text-muted">bars: devices per band</p>
      <LimitLegend thresholds={thresholds} unit={unit} decimals={decimals} range={{ lo, hi }} />
    </div>
  );
}
