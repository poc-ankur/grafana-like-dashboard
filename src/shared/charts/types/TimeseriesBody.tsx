/** Line chart — uPlot, plus a legend for multi-series panels. Previously
 *  inline in Panel.tsx; extracted so it fits the same registry as every
 *  other type (see ../registry.ts). */

import { SERIES_DASH, SERIES_TOKENS, STALE_DASH } from "../seriesStyle";
import type { ChartProps } from "./shared";
import { UplotChart } from "../UplotChart";

export function TimeseriesBody({
  series,
  unit,
  thresholds,
  fill,
  themeKey,
  outliers,
}: Pick<ChartProps, "series" | "unit" | "thresholds" | "fill" | "themeKey" | "outliers">) {
  // Inside a fixed-height panel the chart takes "the rest": it used to take all
  // of it, which pushed the legend out of the clipped body, so a chart of
  // several series showed lines with no way to tell which was which.
  return (
    <div className={fill ? "flex h-full min-h-0 flex-col" : undefined}>
      <div className={fill ? "min-h-0 flex-1" : undefined}>
        <UplotChart series={series} fill={fill} unit={unit} thresholds={thresholds} themeKey={themeKey} outliers={outliers} />
      </div>
      {(series.length > 1 || outliers.length > 0) && (
        <ul aria-label="Legend" className="mt-2.5 flex shrink-0 flex-wrap gap-x-4 gap-y-1.5">
          {/* One line needs no name: the panel's title is it. */}
          {series.length > 1 && series.map((s, i) => (
            <li key={s.key} className="flex items-center gap-1.5 text-[12px] text-muted">
              {/* The same colour and dash as the line it names, so neither
                  staleness nor series identity is colour-only here. */}
              <svg aria-hidden="true" width="28" height="4" className="shrink-0">
                <line
                  x1="0"
                  x2="28"
                  y1="2"
                  y2="2"
                  strokeWidth="2"
                  stroke={s.stale ? "var(--color-stale)" : `var(${SERIES_TOKENS[i % 4]})`}
                  strokeDasharray={(s.stale ? STALE_DASH : SERIES_DASH[i % 4]!).join(" ") || undefined}
                />
              </svg>
              {s.label}
              {s.stale && " (stale)"}
            </li>
          ))}
          {/* The rings UplotChart draws, which nothing else on the chart names. */}
          {outliers.length > 0 && (
            <li className="flex items-center gap-1.5 text-[12px] text-muted">
              <svg aria-hidden="true" width="12" height="12" className="shrink-0">
                <circle cx="6" cy="6" r="4.5" fill="none" strokeWidth="1.5" stroke="var(--color-crit)" />
              </svg>
              Unusual value
            </li>
          )}
        </ul>
      )}
    </div>
  );
}
