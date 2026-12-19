/** Distribution of the latest reading across devices. Stale rows are excluded
 *  from the bins — PanelShell's own footer badge is what labels how many, the
 *  same way it does for every other snapshot type, so this never needs to
 *  repeat that count itself. */

import type { ChartProps } from "./shared";
import { formatValue } from "../../time";

export function HistogramBody({ rows, unit, decimals }: Pick<ChartProps, "rows" | "unit" | "decimals">) {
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

  return (
    <div className="flex h-full flex-col justify-end">
      <div className="flex h-full min-h-[90px] items-end gap-[2px]">
        {bins.map((count, i) => (
          <div
            key={i}
            className="flex-1 rounded-t-[3px] bg-[var(--color-series-1)]"
            style={{ height: `${Math.max((count / peak) * 100, 1.5)}%` }}
            title={`${count} devices · ${formatValue(lo + i * width, unit, decimals)}–${formatValue(lo + (i + 1) * width, unit, decimals)}`}
          />
        ))}
      </div>
      <div className="mt-1.5 flex justify-between font-mono text-[12px] text-muted">
        <span>{formatValue(lo, unit, decimals)}</span>
        <span>{live.length} devices</span>
        <span>{formatValue(hi, unit, decimals)}</span>
      </div>
    </div>
  );
}
