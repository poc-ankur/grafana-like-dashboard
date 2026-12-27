/**
 * Ledger's chrome (docs/ui-revamp-plan.md P7, Variant B — Volt Ledger): a
 * two-line headline and one dominant chart — the worst breaching tracked
 * panel, or the first tracked one when the fleet is clean — annotated with
 * its own threshold lines and breach markers, above the same editable panel
 * grid every other view reads. Nothing here is a panel: the hero chart
 * redraws from whichever panel is worst right now, it is never itself
 * dragged or deleted.
 */

import { useCallback, useMemo, useState } from "react";
import { useDashboard } from "../data/dashboardsStore";
import { useScope } from "../../../shared/scope/scopeStore";
import { useUi } from "../../../app/uiStore";
import { useQuery } from "../../../shared/query/useQuery";
import { HIGH_PRIORITY } from "../../../shared/query/queryClient";
import { effectiveThresholds } from "../domain/panelSpec";
import { resolveRange, clockHM, formatValue, ago } from "../../../shared/time";
import type { QueryRequest } from "../../../shared/query/types";
import { breachLevel, hasPendingSignals, reportingBudget, reportingLevel, type Level, type OrbitSignal } from "../domain/orbitChrome";
import { LEVEL_FILL, LEVEL_STATUS_INK } from "../../../shared/charts/types/helpers";
import { fleetHealthScore, partLevel, scoreLevel, summarizeLedger, thermalHeadroomPct } from "../domain/ledgerChrome";
import { getStream } from "../../../shared/catalog/streams";
import { getFleet } from "../../../shared/catalog/fleet";
import { Chip } from "../../../shared/ui/Chip";
import { LEVEL_LABELS } from "../../../shared/query/labels";
import { useFleetMean } from "./useFleetMean";
import type { ScopeContext } from "../domain/panelQuery";
import { OrbitSignalProbe } from "./OrbitSignalProbe";

const HEARTBEAT_STREAM = "device_shadow";
const HEARTBEAT_FIELD = "online";

function Kpi({ label, value, level }: { label: string; value: string; level?: Level }) {
  return (
    <div className="flex flex-col gap-0.5">
      <span className="font-mono text-[30px] font-semibold leading-none tabular-nums text-ink" style={{ color: level ? LEVEL_STATUS_INK[level] : undefined }}>{value}</span>
      <span className="text-[12px] text-muted">{label}</span>
    </div>
  );
}

function HeroChart({ hero, unit, decimals }: { hero: OrbitSignal; unit?: string; decimals: number }) {
  const series = hero.series[0];
  const points = series?.points ?? [];
  if (points.length < 2) {
    return <p className="flex h-[160px] items-center justify-center text-[13px] text-muted">Not enough readings yet to draw {hero.title}.</p>;
  }

  const thresholds = hero.stats.breaches.map((b) => b.threshold);
  const values = [...points.map((p) => p[1]), ...thresholds];
  const lo = Math.min(...values);
  const hi = Math.max(...values);
  const span = hi - lo || 1;
  const yTop = 6;
  const yBottom = 110;
  const toY = (v: number) => yBottom - ((v - lo) / span) * (yBottom - yTop);

  const t0 = points[0]![0];
  const t1 = points.at(-1)![0];
  const tSpan = t1 - t0 || 1;
  const toX = (t: number) => ((t - t0) / tSpan) * 400;

  const path = points.map(([t, v], i) => `${i === 0 ? "M" : "L"}${toX(t).toFixed(1)},${toY(v).toFixed(1)}`).join(" ");
  const color = series?.stale ? "var(--color-stale)" : "var(--color-series-1)";

  // One marker per breach level actually crossed, at its first crossing.
  const markers = [...new Map(hero.stats.breaches.map((b) => [b.level, b])).values()];

  // Bands are read off the points themselves: each contiguous run at or above
  // the lowest breached line is shaded, so a dip back under it ends the band.
  const lowLine = hero.stats.breaches.length > 0 ? Math.min(...thresholds) : null;
  const hasCrit = hero.stats.breaches.some((b) => b.level === "crit");
  const bands: Array<[number, number]> = [];
  if (lowLine !== null) {
    let start: number | null = null;
    for (const [t, v] of points) {
      if (v >= lowLine && start === null) start = t;
      if (v < lowLine && start !== null) {
        bands.push([start, t]);
        start = null;
      }
    }
    if (start !== null) bands.push([start, t1]);
  }

  return (
    <div>
      <svg viewBox="0 0 400 120" preserveAspectRatio="none" className="chart-wipe-x h-[220px] w-full" role="img" aria-label={`${hero.title} over the window`}>
        {lowLine !== null && (
          <rect x={0} width={400} y={toY(lowLine)} height={yBottom - toY(lowLine)} fill="var(--color-accent-weak)" opacity="0.6" />
        )}
        {bands.map(([from, to]) => (
          <rect
            key={`band-${from}`}
            x={toX(from)}
            width={Math.max(toX(to) - toX(from), 1.5)}
            y={yTop}
            height={yBottom - yTop}
            fill={hasCrit ? "var(--color-crit)" : "var(--color-warn)"}
            opacity="0.14"
          />
        ))}
        {hero.stats.breaches.map((b) => (
          <line
            key={`${b.level}-${b.threshold}`}
            x1={0}
            x2={400}
            y1={toY(b.threshold)}
            y2={toY(b.threshold)}
            stroke={b.level === "crit" ? "var(--color-crit)" : "var(--color-warn)"}
            strokeDasharray="4 3"
            strokeWidth="1"
            vectorEffect="non-scaling-stroke"
          />
        ))}
        {markers.map((b) => (
          <line
            key={`marker-${b.level}`}
            x1={toX(b.firstAt)}
            x2={toX(b.firstAt)}
            y1={yTop}
            y2={yBottom}
            stroke={b.level === "crit" ? "var(--color-crit)" : "var(--color-warn)"}
            strokeOpacity="0.4"
            strokeWidth="1.5"
            vectorEffect="non-scaling-stroke"
          />
        ))}
        {series && !series.stale && (
          <>
            <defs>
              <linearGradient id="ledger-area" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0" style={{ stopColor: "var(--color-series-1)", stopOpacity: 0.22 }} />
                <stop offset="1" style={{ stopColor: "var(--color-series-1)", stopOpacity: 0 }} />
              </linearGradient>
            </defs>
            <path data-area d={`${path} L400,${yBottom} L0,${yBottom} Z`} fill="url(#ledger-area)" />
          </>
        )}
        <path
          d={path}
          fill="none"
          stroke={color}
          strokeWidth="2"
          vectorEffect="non-scaling-stroke"
          strokeDasharray={series?.stale ? "5 4" : undefined}
        />
      </svg>
      <div className="mt-1.5 flex justify-between text-[12px] text-muted">
        <span>{clockHM(t0)}</span>
        <span>
          {formatValue(lo, unit, decimals)}–{formatValue(hi, unit, decimals)}
        </span>
        <span>{clockHM(t1)}</span>
      </div>
      {markers.length > 0 && (
        <ul className="mt-2 flex flex-wrap gap-2">
          {markers.map((b) => (
            <li key={`pill-${b.level}`}>
              <Chip tone={b.level}>
                {LEVEL_LABELS[b.level]} · {formatValue(b.threshold, unit, decimals)} · first {ago(b.firstAt)}
              </Chip>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

function ScoreRing({ score }: { score: number | null }) {
  const ringColor = score === null ? "var(--color-stale)" : LEVEL_FILL[scoreLevel(score)];
  const R = 62;
  const C = 2 * Math.PI * R;
  const frac = score === null ? 0 : score / 100;
  return (
    <svg viewBox="0 0 160 160" className="mx-auto block h-[170px] w-[170px]" role="img" aria-label={score === null ? "Fleet health score unavailable" : `Fleet health ${score} of 100`}>
      <g aria-hidden="true" stroke="var(--color-line)">
        {Array.from({ length: 40 }, (_, i) => {
          const a = (i / 40) * Math.PI * 2;
          return <line key={i} x1={80 + Math.cos(a) * 74} y1={80 + Math.sin(a) * 74} x2={80 + Math.cos(a) * 78} y2={80 + Math.sin(a) * 78} />;
        })}
      </g>
      <circle cx="80" cy="80" r={R} fill="none" stroke="var(--color-sunken)" strokeWidth="10" />
      <circle
        className="chart-arc"
        cx="80"
        cy="80"
        r={R}
        fill="none"
        stroke={ringColor}
        strokeWidth="10"
        strokeLinecap="round"
        strokeDasharray={`${C * frac} ${C}`}
        transform="rotate(-90 80 80)"
      />
      <text x="80" y="86" textAnchor="middle" className="fill-ink font-medium" style={{ fontSize: 44 }}>
        {score ?? "—"}
      </text>
      <text x="80" y="106" textAnchor="middle" className="fill-muted" style={{ fontSize: 11 }}>
        of 100
      </text>
    </svg>
  );
}

function ScoreCard({ health }: { health: ReturnType<typeof fleetHealthScore> }) {
  return (
    <div className="card-edge rounded-[var(--radius-panel)] p-5 lg:w-[340px] lg:shrink-0">
      <h3 className="text-[16px] font-medium text-ink">Fleet health</h3>
      <p className="mt-0.5 text-[12px] text-muted">Mean of {health.parts.length || 4} signal{health.parts.length === 1 ? "" : "s"}</p>
      <div className="mt-3">
        <ScoreRing score={health.score} />
      </div>
      <ul className="mt-4 flex flex-col gap-3 text-[13px]">
        {health.parts.map((p) => (
          <li key={p.key} className="grid grid-cols-[110px_1fr_auto] items-center gap-3">
            <span className="text-muted">{p.label}</span>
            <span aria-hidden="true" className="h-1.5 rounded-full bg-grid">
              <span
                className="chart-wipe-x chart-ease-size block h-full rounded-full"
                // Charge is neutral on purpose (partLevel): half-charged is not unhealthy.
                style={{ width: `${p.pct}%`, background: partLevel(p.key, p.pct) ? LEVEL_FILL[partLevel(p.key, p.pct)!] : "var(--color-muted)" }}
              />
            </span>
            <span className="font-mono tabular-nums text-ink">{Math.round(p.pct)}%</span>
          </li>
        ))}
      </ul>
    </div>
  );
}

export function LedgerChrome() {
  const panels = useDashboard((s) => s.dashboard.panels);
  const fleetId = useScope((s) => s.fleetId);
  const deviceId = useScope((s) => s.deviceId);
  const region = useScope((s) => s.region);
  const range = useScope((s) => s.range);
  const now = useScope((s) => s.now);
  const forcedFault = useUi((s) => s.forcedFault);

  const ctx = useMemo<ScopeContext>(() => ({ fleetId, deviceId, region, range, now }), [fleetId, deviceId, region, range, now]);

  const heartbeatRequest = useMemo<QueryRequest>(() => {
    const { from, to } = resolveRange(range, ctx.now);
    return {
      mode: "snapshot",
      stream: HEARTBEAT_STREAM,
      fields: [HEARTBEAT_FIELD],
      fleetId,
      deviceId: deviceId ?? undefined,
      region: region ?? undefined,
      from,
      to,
      aggregation: "last",
      seriesLimit: 1,
    };
  }, [fleetId, deviceId, region, range, ctx.now]);
  const { result: heartbeat } = useQuery(heartbeatRequest, [heartbeatRequest, forcedFault], HIGH_PRIORITY);

  const scopeWindow = useMemo(() => {
    const { from, to } = resolveRange(range, ctx.now);
    return { fleetId, deviceId: deviceId ?? undefined, region: region ?? undefined, from, to };
  }, [fleetId, deviceId, region, range, ctx.now]);
  const avgSoh = useFleetMean("battery", "soh_pct", scopeWindow);
  const avgSoc = useFleetMean("battery", "soc_pct", scopeWindow);
  const avgCellTemp = useFleetMean("battery", "cell_temp_max_c", scopeWindow);

  const ledgerPanels = useMemo(() => panels.filter((p) => p.layouts.ledger !== null), [panels]);
  const trackedPanels = useMemo(() => ledgerPanels.filter((p) => p.viz === "timeseries" && effectiveThresholds(p).length > 0), [ledgerPanels]);
  const trackedIds = useMemo(() => new Set(trackedPanels.map((p) => p.id)), [trackedPanels]);

  const [signals, setSignals] = useState<Record<string, OrbitSignal>>({});
  const handleSignal = useCallback((panelId: string, signal: OrbitSignal | null) => {
    setSignals((prev) => {
      if ((prev[panelId] ?? null) === signal) return prev;
      const next = { ...prev };
      if (signal) next[panelId] = signal;
      else delete next[panelId];
      return next;
    });
  }, []);

  // Which tracked panels have answered at all — gates the headline and hero so
  // an empty first paint is never read as "nothing is wrong / nothing to watch".
  const [settled, setSettled] = useState<ReadonlySet<string>>(() => new Set());
  const handleSettle = useCallback((panelId: string) => {
    setSettled((prev) => (prev.has(panelId) ? prev : new Set(prev).add(panelId)));
  }, []);
  const pending = hasPendingSignals(trackedIds, settled);

  const liveSignals = useMemo(
    () => Object.entries(signals).filter(([id]) => trackedIds.has(id)).map(([, s]) => s),
    [signals, trackedIds],
  );
  const budget = heartbeat.status === "ok" ? reportingBudget(heartbeat.freshness) : null;
  const summary = summarizeLedger(liveSignals, budget ?? { reportingPct: 0, staleCount: 0, totalCount: 0, withinTarget: false }, trackedPanels.length);
  const noData = !pending && trackedPanels.length > 0 && liveSignals.length === 0;
  const hero = liveSignals.find((s) => s.panelId === summary.heroPanelId) ?? null;
  const firstBreach = hero?.stats.breaches[0];
  const cellField = getStream("battery")?.fields.find((f) => f.key === "cell_temp_max_c");
  const health = fleetHealthScore({
    reportingPct: budget ? budget.reportingPct : null,
    sohPct: avgSoh,
    socPct: avgSoc,
    thermalPct:
      avgCellTemp !== null && cellField?.critAbove !== undefined && cellField.min !== undefined
        ? thermalHeadroomPct(avgCellTemp, cellField.critAbove, cellField.min)
        : null,
  });

  return (
    <section className="mb-6" aria-label="Fleet reporting summary">
      {trackedPanels.map((spec) => (
        <OrbitSignalProbe key={spec.id} spec={spec} ctx={ctx} onSignal={handleSignal} onSettle={handleSettle} />
      ))}

      <p className="text-[12px] text-muted">
        Window {range} · {getFleet(fleetId)?.name ?? fleetId}
      </p>
      <h2 className="mt-2 max-w-[24ch] text-[44px] font-medium leading-[1.05] tracking-[-0.02em] text-ink">
        {budget ? summary.headline : "Loading fleet health…"}
      </h2>
      <p className="mt-3 text-[15px] text-muted">
        {pending ? `Checking thresholds on ${trackedPanels.length} panel${trackedPanels.length === 1 ? "" : "s"}…` : summary.subheadline}
      </p>

      <div className="mt-5 flex flex-col gap-4 lg:flex-row">
      <div className="card-edge min-w-0 flex-1 rounded-[var(--radius-panel)] p-5">
      <div className="flex flex-wrap gap-x-10 gap-y-3 divide-line">
        <Kpi label="Reporting" value={budget ? `${budget.reportingPct.toFixed(1)}%` : "—"} level={budget ? reportingLevel(budget.reportingPct) : undefined} />
        <Kpi
          label="Peak value"
          value={hero && hero.series[0] ? formatValue(Math.max(...hero.series[0].points.map((p) => p[1])), hero.unit, hero.decimals) : "—"}
        />
        <Kpi label="Breaches" value={pending || noData ? "—" : String(summary.breachingCount)} level={!pending && liveSignals.length > 0 ? breachLevel(liveSignals) : undefined} />
        <Kpi label="First breach" value={firstBreach ? ago(firstBreach.firstAt) : "—"} />
      </div>

      <div className="mt-4 rounded-[var(--radius-panel)] border border-line bg-sunken p-4">
        <p className="mb-2 text-[13px] font-medium text-ink">{hero ? hero.title : pending ? "Reading panels…" : noData ? "No data to chart" : "No panel to show yet"}</p>
        {hero ? (
          <HeroChart hero={hero} unit={hero.unit} decimals={hero.decimals} />
        ) : (
          <p className="flex h-[160px] items-center justify-center text-[13px] text-muted">
            {pending ? "Reading thresholds…" : noData ? "Try another fleet, range or filter." : "Give a panel in this view a threshold to make it the hero chart."}
          </p>
        )}
      </div>
      </div>
      <ScoreCard health={health} />
      </div>
    </section>
  );
}
