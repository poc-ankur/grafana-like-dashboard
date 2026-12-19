/** Line chart — uPlot, plus a legend for multi-series panels. Previously
 *  inline in Panel.tsx; extracted so it fits the same registry as every
 *  other type (see ../registry.ts). */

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
      {series.length > 1 && (
        <ul className="mt-2.5 flex shrink-0 flex-wrap gap-x-4 gap-y-1.5">
          {series.map((s, i) => (
            <li key={s.key} className="flex items-center gap-1.5 text-[12px] text-muted">
              <span
                aria-hidden="true"
                className="inline-block h-0.5 w-3 rounded-full"
                style={
                  s.stale
                    ? {
                        // Matches the chart's own dash pattern for this
                        // series, so the legend swatch isn't the one place
                        // staleness is colour-only.
                        backgroundImage: "repeating-linear-gradient(90deg, var(--color-stale) 0 3px, transparent 3px 5px)",
                      }
                    : { background: `var(--color-series-${(i % 4) + 1})` }
                }
              />
              {s.label}
              {s.stale && " (stale)"}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
