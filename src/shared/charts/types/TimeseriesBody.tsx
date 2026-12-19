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
  return (
    <>
      <UplotChart series={series} fill={fill} unit={unit} thresholds={thresholds} themeKey={themeKey} outliers={outliers} />
      {series.length > 1 && (
        <ul className="mt-2.5 flex flex-wrap gap-x-4 gap-y-1.5">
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
    </>
  );
}
