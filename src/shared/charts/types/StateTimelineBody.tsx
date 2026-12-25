/** State timeline — an enum field's value over time, collapsed into bands. */

import { Chip } from "../../ui/Chip";
import type { ChartProps } from "./shared";
import { ago, clockHM } from "../../time";
import { getField } from "../../catalog/streams";
import { stripThickness, useElementSize } from "../useElementSize";

const TROUBLE = new Set(["error", "fault", "warn"]);
const STRIPES = "repeating-linear-gradient(135deg, transparent 0 3px, var(--color-surface) 3px 4px)";

export function StateTimelineBody({ series, stream, field }: Pick<ChartProps, "series" | "stream" | "field">) {
  const { ref, width, height } = useElementSize<HTMLDivElement>();
  const thickness = stripThickness(width, height, 64, 240);
  const spec = getField(stream, field);
  const values = spec?.values ?? [];
  const points = series[0]?.points ?? [];
  if (points.length === 0 || values.length === 0) return null;

  const from = points[0]![0];
  const to = points.at(-1)![0];
  const span = to - from || 1;

  // Collapse consecutive identical states into bands.
  const bands: Array<{ state: number; from: number; to: number }> = [];
  for (const [t, v] of points) {
    const state = Math.round(v);
    const last = bands.at(-1);
    if (last && last.state === state) last.to = t;
    else bands.push({ state, from: t, to: t });
  }

  // Meaning first, palette second: a state called "error" or "fault" must read
  // as trouble wherever it appears, whichever enum it belongs to. "idle" is the
  // one deliberately quiet state. Any other name gets a series colour by its
  // position, so an enum this map has never heard of is still visible.
  const NAMED: Record<string, string> = {
    error: "var(--color-crit)",
    fault: "var(--color-warn)",
    warn: "var(--color-warn)",
    charge: "var(--color-series-3)",
    ride: "var(--color-series-1)",
    info: "var(--color-series-3)",
    idle: "var(--color-grid)",
  };
  const colorFor = (state: number) => {
    const name = values[state];
    if (name !== undefined && NAMED[name]) return NAMED[name];
    return `var(--color-series-${(state % 4) + 1})`;
  };

  return (
    <div ref={ref} className="flex h-full flex-col justify-center @container">
      <div className="chart-wipe-x flex h-5 w-full gap-px overflow-hidden rounded-[4px]" style={thickness ? { height: thickness } : undefined} role="img" aria-label={`${field} over time`}>
        {bands.map((band, i) => (
          <span
            key={`${band.from}-${i}`}
            title={`${values[band.state] ?? band.state} · ${ago(band.from)}`}
            style={{
              width: `${Math.max(((band.to - band.from) / span) * 100, 0.4)}%`,
              background: colorFor(band.state),
            }}
          >
            {/* Trouble is striped as well as coloured: a view's own series hues
                can sit close to amber and red. An overlay, so the band keeps
                its plain colour underneath. */}
            {TROUBLE.has(values[band.state] ?? "") && <i data-stripes className="block h-full w-full" style={{ backgroundImage: STRIPES }} />}
          </span>
        ))}
      </div>
      {/* Always shown: it was hidden below 480px, which left the ordinary 400px
          panel with a strip of bands that said nothing about when. Two short
          labels fit at any width a panel can be. */}
      <div className="mt-1.5 flex justify-between text-[12px] text-muted">
        <span>{clockHM(from)}</span>
        <span>{clockHM(to)}</span>
      </div>
      <ul className="mt-2.5 flex flex-wrap gap-1.5">
        {values.map((name, state) => (
          <li key={name}>
            <Chip dot={colorFor(state)}>{name}</Chip>
          </li>
        ))}
      </ul>
    </div>
  );
}
