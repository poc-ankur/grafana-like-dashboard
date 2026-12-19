/**
 * Topology's KPI strip (Variant C — Paper Topology): four tiles, each a
 * headline number, a change pill and a sparkline, read from the same
 * timeseries queries a panel would run. They are chrome, not panels — fixed,
 * computed, nothing to drag — and they refuse to draw a trend from fewer
 * than two readings rather than invent one.
 */

import { useMemo } from "react";
import { useScope } from "../../scope/data/scopeStore";
import { useQuery } from "../../../shared/query/useQuery";
import { HIGH_PRIORITY } from "../../../shared/query/queryClient";
import { formatValue, resolveRange } from "../../../shared/time";
import { getField } from "../../../shared/catalog/streams";
import { LEVEL_COLOR, thresholdLevel } from "../../../shared/charts/types/helpers";
import type { Aggregation, QueryRequest } from "../../../shared/query/types";
import { Icon } from "../../../shared/ui/Icon";

interface Tile {
  label: string;
  stream: string;
  field: string;
  aggregation: Aggregation;
  unit: string;
  decimals: number;
}

const TILES: Tile[] = [
  { label: "Fleet SOC", stream: "battery", field: "soc_pct", aggregation: "avg", unit: "%", decimals: 0 },
  { label: "Pack voltage", stream: "battery", field: "pack_voltage_v", aggregation: "avg", unit: "V", decimals: 1 },
  { label: "Peak cell temperature", stream: "battery", field: "cell_temp_max_c", aggregation: "max", unit: "°C", decimals: 1 },
  { label: "Average speed", stream: "vehicle", field: "speed_kmph", aggregation: "avg", unit: "km/h", decimals: 0 },
];

function Sparkline({ points }: { points: number[] }) {
  const min = Math.min(...points);
  const max = Math.max(...points);
  const span = max - min || 1;
  const coords = points.map((v, i) => `${(i / (points.length - 1)) * 100},${36 - ((v - min) / span) * 32}`);
  return (
    <svg viewBox="0 0 100 40" preserveAspectRatio="none" className="h-10 w-full" aria-hidden="true">
      <polygon points={`0,40 ${coords.join(" ")} 100,40`} fill="var(--color-accent-weak)" opacity="0.7" />
      <polyline points={coords.join(" ")} fill="none" stroke="var(--color-accent-mark)" strokeWidth="1.5" vectorEffect="non-scaling-stroke" />
    </svg>
  );
}

function KpiTile({ tile }: { tile: Tile }) {
  const fleetId = useScope((s) => s.fleetId);
  const deviceId = useScope((s) => s.deviceId);
  const region = useScope((s) => s.region);
  const range = useScope((s) => s.range);
  const tick = useScope((s) => s.tick);

  const request = useMemo<QueryRequest>(() => {
    const { from, to } = resolveRange(range, Date.now());
    return {
      mode: "timeseries",
      stream: tile.stream,
      fields: [tile.field],
      aggregation: tile.aggregation,
      fleetId,
      deviceId: deviceId ?? undefined,
      region: region ?? undefined,
      from,
      to,
      seriesLimit: 1,
      maxPoints: 40,
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tile, fleetId, deviceId, region, range, tick]);
  const { result } = useQuery(request, [request], HIGH_PRIORITY);

  const values = result.status === "ok" ? (result.series[0]?.points.map((p) => p[1]) ?? []) : [];
  const last = values.at(-1);
  const first = values[0];
  // Only a field with catalog limits is judged. Colouring SOC or speed red/amber
  // would claim a verdict the data does not carry; an ok value stays neutral ink.
  const spec = getField(tile.stream, tile.field);
  const limits = [
    ...(spec?.warnAbove !== undefined ? [{ value: spec.warnAbove, level: "warn" as const }] : []),
    ...(spec?.critAbove !== undefined ? [{ value: spec.critAbove, level: "crit" as const }] : []),
  ];
  const level = last !== undefined && limits.length > 0 ? thresholdLevel(last, limits) : null;
  const change = values.length >= 2 && last !== undefined && first !== undefined && first !== 0 ? ((last - first) / Math.abs(first)) * 100 : null;

  return (
    <div className="card-edge rounded-[var(--radius-panel)] px-4 py-3">
      <p className="text-[13px] text-muted">{tile.label}</p>
      <div className="mt-1 flex items-end justify-between gap-3">
        <div>
          <p className="whitespace-nowrap font-mono text-[22px] font-medium leading-none tabular-nums" style={{ color: level ? LEVEL_COLOR[level] : "var(--color-ink)" }}>
            {last === undefined ? "—" : formatValue(last, tile.unit, tile.decimals)}
          </p>
          {change !== null && (
            <span className="mt-2 inline-block rounded-full bg-sunken px-2 py-0.5 font-mono text-[11px] text-muted">
              <Icon name={change >= 0 ? "caretUp" : "caretDown"} className="mr-1" />
              {Math.abs(change).toFixed(1)}%
            </span>
          )}
        </div>
        <div className="w-[45%] min-w-[80px]">{values.length >= 2 ? <Sparkline points={values} /> : null}</div>
      </div>
    </div>
  );
}

export function TopologyKpis() {
  return (
    <div className="mb-4 grid grid-cols-2 gap-3 lg:grid-cols-4">
      {TILES.map((tile) => (
        <KpiTile key={tile.label} tile={tile} />
      ))}
    </div>
  );
}
