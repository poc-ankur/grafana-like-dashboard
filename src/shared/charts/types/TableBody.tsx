/** Devices-by-latest-reading table — stale rows sorted first, never hidden. */

import { Chip } from "../../ui/Chip";
import { LEVEL_LABELS } from "../../query/labels";
import type { ChartProps } from "./shared";
import { ago, formatValue } from "../../time";
import { Icon } from "../../ui/Icon";
import { LEVEL_COLOR, thresholdLevel } from "./helpers";

const SHOWN = 60;

export function TableBody({
  rows,
  freshness,
  unit,
  decimals,
  thresholds,
  onPickDevice,
}: Pick<ChartProps, "rows" | "unit" | "decimals" | "thresholds" | "onPickDevice"> & Partial<Pick<ChartProps, "freshness">>) {
  // Stale first: the rows that need attention should not be below the fold.
  const sorted = [...rows].sort((a, b) => Number(b.stale) - Number(a.stale) || a.lastAt - b.lastAt).slice(0, SHOWN);
  // The rows are themselves capped, so the fleet's size comes from freshness.
  const total = freshness?.totalCount ?? rows.length;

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
                    className="group/pick inline-flex items-center gap-1 font-mono text-[12px] text-accent-text underline-offset-2 hover:underline"
                    title="View this device on its own: the dashboard narrows to it, with a way back"
                  >
                    {row.deviceId}
                    {/* A drill-in cue: without it the ID reads as plain text. */}
                    <Icon name="chevronRight" className="text-[8px] opacity-60 group-hover/pick:opacity-100" />
                  </button>
                </td>
                <td className="px-1 py-1.5 text-muted">{row.model}</td>
                <td
                  className="px-1 py-1.5 text-right font-mono tabular-nums"
                  style={{ color: row.stale ? "var(--color-stale)" : LEVEL_COLOR[level] }}
                >
                  {formatValue(row.value, unit, decimals)}
                  {/* A reading over a limit says so in a word. Not on a stale
                      one: an old value is not a current breach. */}
                  {!row.stale && level !== "ok" && (
                    <Chip tone={level} className="ml-1.5 font-sans">
                      {LEVEL_LABELS[level]}
                    </Chip>
                  )}
                </td>
                <td className="px-1 py-1.5 text-right font-mono text-[12px]">
                  {row.stale ? (
                    <Chip tone="warn">stale · {ago(row.lastAt)}</Chip>
                  ) : (
                    <span className="text-muted">{ago(row.lastAt)}</span>
                  )}
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
      {total > sorted.length && (
        <p className="px-1 py-1.5 text-[12px] text-muted">
          {sorted.length} of {total.toLocaleString()} devices, stale first
        </p>
      )}
    </div>
  );
}
