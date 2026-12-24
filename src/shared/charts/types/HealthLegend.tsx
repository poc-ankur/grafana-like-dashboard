/**
 * The key for charts that colour each point by the device's health.
 *
 * The scatter charts coloured points green, amber, grey or red with no
 * explanation, so a viewer had to guess that orange meant something. Only the
 * classes actually present are listed, each with its count, and the word sits
 * beside every swatch (colour is never the only carrier).
 */

import { HEALTH_COLOR } from "./helpers";
import { Chip, type ChipTone } from "../../ui/Chip";

const ORDER = ["live", "degraded", "stale", "dead"] as const;
const TONE: Record<(typeof ORDER)[number], ChipTone> = { live: "ok", degraded: "warn", stale: "neutral", dead: "crit" };

export function HealthLegend({ rows }: { rows: ReadonlyArray<{ health: string }> }) {
  const counts = new Map<string, number>();
  for (const r of rows) counts.set(r.health, (counts.get(r.health) ?? 0) + 1);
  const present = ORDER.filter((h) => counts.has(h));
  if (present.length === 0) return null;

  return (
    <ul aria-label="Legend" className="flex flex-wrap items-center gap-1.5">
      {present.map((h) => (
        <li key={h}>
          <Chip tone={TONE[h]} dot={HEALTH_COLOR[h]}>
            {h} {counts.get(h)}
          </Chip>
        </li>
      ))}
    </ul>
  );
}
