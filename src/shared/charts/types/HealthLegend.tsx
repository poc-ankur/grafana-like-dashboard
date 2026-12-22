/**
 * The key for charts that colour each point by the device's health.
 *
 * The scatter charts coloured points green, amber, grey or red with no
 * explanation, so a viewer had to guess that orange meant something. Only the
 * classes actually present are listed, each with its count, and the word sits
 * beside every swatch (colour is never the only carrier).
 */

import { HEALTH_COLOR } from "./helpers";

const ORDER = ["live", "degraded", "stale", "dead"] as const;

export function HealthLegend({ rows }: { rows: ReadonlyArray<{ health: string }> }) {
  const counts = new Map<string, number>();
  for (const r of rows) counts.set(r.health, (counts.get(r.health) ?? 0) + 1);
  const present = ORDER.filter((h) => counts.has(h));
  if (present.length === 0) return null;

  return (
    <ul aria-label="Legend" className="flex flex-wrap items-center gap-x-3 gap-y-0.5 text-[12px] text-muted">
      {present.map((h) => (
        <li key={h} className="flex items-center gap-1">
          <i aria-hidden="true" className="inline-block h-2 w-2 rounded-full" style={{ background: HEALTH_COLOR[h] }} />
          {h} {counts.get(h)}
        </li>
      ))}
    </ul>
  );
}
