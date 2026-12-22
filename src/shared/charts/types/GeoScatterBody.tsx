/**
 * Geo scatter — devices positioned by `gps.lat`/`gps.lon`, no map tiles and
 * no new dependency (just the two fields, read the same way bubbleScatter
 * reads its second field). A flat lat/lon plot distorts shape and distance
 * the way any projection-free plot does; it is honest about position
 * relative to other points in the same query, not about true geography.
 */

import type { ChartProps } from "./shared";
import { HEALTH_COLOR } from "./helpers";
import { HealthLegend } from "./HealthLegend";
import { unitsHigh, useElementSize } from "../useElementSize";

export function GeoScatterBody({ rows, extraFields }: Pick<ChartProps, "rows" | "extraFields">) {
  const { ref, width, height } = useElementSize<HTMLDivElement>();
  const H = unitsHigh(width, height);
  const lonKey = extraFields[0];
  if (!lonKey) {
    return <p className="p-2 text-[12px] leading-relaxed text-muted">Set the field to latitude and pick longitude as the second field, in the panel editor.</p>;
  }

  const points = rows
    .filter((r) => !r.stale && r.extraValues?.[0] !== undefined)
    .map((r) => ({ id: r.deviceId, lat: r.value, lon: r.extraValues![0]!, health: r.health }));
  if (points.length === 0) return null;

  const lats = points.map((p) => p.lat);
  const lons = points.map((p) => p.lon);
  const latSpan = Math.max(...lats) - Math.min(...lats) || 1;
  const lonSpan = Math.max(...lons) - Math.min(...lons) || 1;
  const latMin = Math.min(...lats);
  const lonMin = Math.min(...lons);

  const toX = (lon: number) => 4 + ((lon - lonMin) / lonSpan) * 92;
  // Latitude increases northward; SVG y increases downward, so this is inverted.
  const toY = (lat: number) => H - 4 - ((lat - latMin) / latSpan) * (H - 8);

  return (
    <div className="flex h-full flex-col gap-1">
    <div ref={ref} className="min-h-[110px] w-full flex-1">
    <svg viewBox={`0 0 100 ${H}`} className="h-full w-full" role="img" aria-label={`${points.length} devices by location`}>
      <rect x="0" y="0" width="100" height={H} fill="var(--color-sunken)" />
      {points.map((p) => (
        <circle key={p.id} cx={toX(p.lon)} cy={toY(p.lat)} r="1.4" fill={HEALTH_COLOR[p.health] ?? "var(--color-series-1)"} fillOpacity="0.8">
          <title>
            {p.id}: {p.lat.toFixed(3)}, {p.lon.toFixed(3)}
          </title>
        </circle>
      ))}
    </svg>
    </div>
    {/* What the picture covers and what its colours mean: it was bare dots. */}
    <p className="text-[12px] text-muted">
      Latitude {Math.min(...lats).toFixed(2)} to {Math.max(...lats).toFixed(2)}, longitude {Math.min(...lons).toFixed(2)} to {Math.max(...lons).toFixed(2)}
    </p>
    <HealthLegend rows={points} />
    {points.length < rows.length && <p className="text-[12px] text-muted">{points.length} of {rows.length} devices plotted; devices not reporting are left out</p>}
    </div>
  );
}
