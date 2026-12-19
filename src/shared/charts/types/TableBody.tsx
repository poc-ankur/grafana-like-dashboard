/** Devices-by-latest-reading table — stale rows sorted first, never hidden. */

import type { ChartProps } from "./shared";
import { ago, formatValue } from "../../time";
import { LEVEL_COLOR, thresholdLevel } from "./helpers";

export function TableBody({
  rows,
  unit,
  decimals,
  thresholds,
  onPickDevice,
}: Pick<ChartProps, "rows" | "unit" | "decimals" | "thresholds" | "onPickDevice">) {
  // Stale first: the rows that need attention should not be below the fold.
  const sorted = [...rows].sort((a, b) => Number(b.stale) - Number(a.stale) || a.lastAt - b.lastAt).slice(0, 60);

  return (
    <div className="-mx-1 h-full overflow-auto">
      <table className="w-full border-collapse text-[12px]">
        <caption className="sr-only">Devices with their latest reading and age</caption>
        <thead>
          <tr className="text-left text-[12px] text-muted">
            <th scope="col" className="px-1 pb-1.5 font-medium">Device</th>
            <th scope="col" className="px-1 pb-1.5 font-medium">Model</th>
            <th scope="col" className="px-1 pb-1.5 text-right font-medium">Value</th>
            <th scope="col" className="px-1 pb-1.5 text-right font-medium">Last reading</th>
          </tr>
        </thead>
        <tbody>
          {sorted.map((row) => {
            const level = thresholdLevel(row.value, thresholds);
            return (
              <tr key={row.deviceId} className="border-t border-grid">
                <td className="px-1 py-1.5">
                  <button
                    type="button"
                    onClick={() => onPickDevice(row.deviceId)}
                    className="font-mono text-[12px] text-accent-text underline-offset-2 hover:underline"
                    title="Open this device in device scope"
                  >
                    {row.deviceId}
                  </button>
                </td>
                <td className="px-1 py-1.5 text-muted">{row.model}</td>
                <td
                  className="px-1 py-1.5 text-right font-mono tabular-nums"
                  style={{ color: row.stale ? "var(--color-stale)" : LEVEL_COLOR[level] }}
                >
                  {formatValue(row.value, unit, decimals)}
                </td>
                <td className="px-1 py-1.5 text-right font-mono text-[12px]">
                  <span className={row.stale ? "text-warn-ink" : "text-muted"}>
                    {row.stale ? `stale · ${ago(row.lastAt)}` : ago(row.lastAt)}
                  </span>
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
