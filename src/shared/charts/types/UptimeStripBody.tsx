/**
 * Uptime strip — whether anything reported in each of 24 equal slices of the
 * current window. This is presence, not a computed uptime percentage: a
 * slice with a devices' worth of readings and one with a single straggler
 * both read "reporting" here. That is an honest limit to state, rather than
 * to paper over with an invented precision the data doesn't support — a true
 * per-device uptime percentage would need the Worker to report counts per
 * bucket, which it does not do today.
 */

import type { ChartProps } from "./shared";
import { clockHM } from "../../time";

const CELLS = 24;

export function UptimeStripBody({ series }: Pick<ChartProps, "series">) {
  const points = series.flatMap((s) => s.points);
  if (points.length === 0) return null;

  const times = points.map((p) => p[0]);
  const tMin = Math.min(...times);
  const tMax = Math.max(...times);
  const span = tMax - tMin || 1;

  const present = new Array(CELLS).fill(false) as boolean[];
  for (const [t] of points) {
    const cell = Math.min(Math.floor(((t - tMin) / span) * CELLS), CELLS - 1);
    present[cell] = true;
  }
  const presentCount = present.filter(Boolean).length;

  return (
    <div className="flex h-full flex-col justify-center @container">
      <div role="img" aria-label={`${presentCount} of ${CELLS} periods had at least one reading`} className="flex gap-[3px]">
        {present.map((ok, i) => (
          <span
            key={i}
            className="aspect-square flex-1 rounded-[2px]"
            style={{ background: ok ? "var(--color-ok)" : "var(--color-crit)" }}
            title={ok ? "Reported" : "No readings this period"}
          />
        ))}
      </div>
      <div className="mt-1.5 flex justify-between font-mono text-[11px] text-muted">
        <span>{clockHM(tMin)}</span>
        <span>
          {presentCount}/{CELLS} reporting
        </span>
        <span>{clockHM(tMax)}</span>
      </div>
    </div>
  );
}
