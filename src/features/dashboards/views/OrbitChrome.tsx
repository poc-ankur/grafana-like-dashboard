/**
 * Orbit's chrome (docs/ui-revamp-plan.md P6, Variant A — Ember Orbit): a
 * full-bleed hero (computed headline, a large radial dial with the fleet's
 * threshold-bearing panels orbiting it, two stat triplets) and a root-cause
 * card, all above the same editable panel grid every other view reads. None
 * of this is a panel — there is nothing here to drag or delete, only to
 * recompute, per the "fixed chrome vs editable panel" line §2 draws.
 */

import { useCallback, useMemo, useState } from "react";
import { useDashboard } from "../data/dashboardsStore";
import { useScope } from "../../../shared/scope/scopeStore";
import { useUi } from "../../../app/uiStore";
import { SHOW_SHARE } from "../../../app/featureFlags";
import { useQuery } from "../../../shared/query/useQuery";
import { HIGH_PRIORITY } from "../../../shared/query/queryClient";
import { effectiveThresholds } from "../domain/panelSpec";
import { formatValue, resolveRange } from "../../../shared/time";
import type { QueryRequest } from "../../../shared/query/types";
import { breachLevel, hasPendingSignals, reportingBudget, reportingLevel, signalLevel, summarizeOrbit, type Level, type OrbitSignal } from "../domain/orbitChrome";
import type { ScopeContext } from "../domain/panelQuery";
import { Chip } from "../../../shared/ui/Chip";
import { LEVEL_FILL, LEVEL_STATUS_INK } from "../../../shared/charts/types/helpers";
import { getStream } from "../../../shared/catalog/streams";
import { OrbitSignalProbe } from "./OrbitSignalProbe";
import { useFleetMean } from "./useFleetMean";
import { Icon } from "../../../shared/ui/Icon";
import { arriveAt } from "../../../shared/ui/arrive";

// A heartbeat stream every device carries, independent of which panels a
// user happens to have in Orbit's grid — the dial stays present even on a
// brand-new dashboard with nothing tracked yet.
const HEARTBEAT_STREAM = "device_shadow";
const HEARTBEAT_FIELD = "online";

// Dial geometry, in SVG user units, after the Ember Orbit reference: centre at
// the hero's bottom edge, three rings with the tick arc just outside them.
const DIAL_W = 1000;
// A little room under the baseline, so the gauge's round ends and knob are whole.
const DIAL_H = 450;
const CENTER = { x: 500, y: 440 };
const DISC_R = 136;
const GAUGE_R = 112;
const RINGS = [190, 245, 296];
const GLOW_R = RINGS[2]! + 10;
const TICK_R = { from: GLOW_R, minor: GLOW_R + 7, major: GLOW_R + 14 };
const GAUGE_START = 180;
const GAUGE_SWEEP = 180;
const LABEL = { width: 150, height: 60, gap: 24, worstGap: 30 };

// Where signals sit, as points in the dial's own units. The worst one takes the
// upper right. Each label sits beside its dot, pointing away from the centre,
// and every slot is chosen so those labels stay in the band the two text
// columns leave free and never cover one another.
interface Slot {
  x: number;
  y: number;
}
const WORST_SLOT: Slot = { x: 630, y: 135 };
const OTHER_SLOTS: Slot[] = [
  { x: 430, y: 150 },
  { x: 735, y: 240 },
  { x: 390, y: 230 },
  { x: 775, y: 330 },
  { x: 265, y: 330 },
];

function polar(cx: number, cy: number, r: number, angleDeg: number): { x: number; y: number } {
  const a = (angleDeg * Math.PI) / 180;
  return { x: cx + r * Math.cos(a), y: cy + r * Math.sin(a) };
}

/** One signal's own reading, formatted the same way its panel shows it —
 *  "no reading yet" is honest, never a placeholder number. */
function nodeReading(signal: OrbitSignal): string | null {
  const primary = signal.stats.series[0];
  if (!primary) return null;
  return formatValue(primary.last, signal.unit, signal.decimals);
}

function OrbitDial({
  pct,
  label,
  rangeLabel,
  signals,
  worstId,
}: {
  pct: number;
  label: string;
  rangeLabel: string;
  signals: OrbitSignal[];
  worstId: string | null;
}) {
  const frac = Math.min(Math.max(pct / 100, 0), 1);
  const gaugeColor = LEVEL_FILL[reportingLevel(pct)];
  const gaugeArc = (fromFrac: number, toFrac: number) => {
    const p1 = polar(CENTER.x, CENTER.y, GAUGE_R, GAUGE_START + GAUGE_SWEEP * fromFrac);
    const p2 = polar(CENTER.x, CENTER.y, GAUGE_R, GAUGE_START + GAUGE_SWEEP * toFrac);
    const large = (toFrac - fromFrac) * GAUGE_SWEEP > 180 ? 1 : 0;
    return `M${p1.x},${p1.y} A${GAUGE_R},${GAUGE_R} 0 ${large} 1 ${p2.x},${p2.y}`;
  };
  const knob = polar(CENTER.x, CENTER.y, GAUGE_R, GAUGE_START + GAUGE_SWEEP * frac);

  // Worst first, then everyone else in stable order; anything past the free
  // slots is dropped rather than crowded in (the grid below still shows it).
  const ordered = [
    ...signals.filter((s) => s.panelId === worstId),
    ...signals.filter((s) => s.panelId !== worstId),
  ];
  // With nothing breaching there is no highlighted node, so its slot is free for
  // a sixth signal rather than doubling one up.
  const free = worstId ? OTHER_SLOTS : [...OTHER_SLOTS, WORST_SLOT];
  let next = 0;
  const placed = ordered.slice(0, OTHER_SLOTS.length + 1).map((signal) => {
    const isWorst = signal.panelId === worstId;
    const slot = isWorst ? WORST_SLOT : free[next++]!;
    return { signal, isWorst, x: slot.x, y: slot.y };
  });
  const worst = placed.find((p) => p.isWorst);

  return (
    <svg viewBox={`0 0 ${DIAL_W} ${DIAL_H}`} className="block h-auto w-full" role="img" aria-label={label}>
      <defs>
        <radialGradient id="orbit-glow" cx="50%" cy="50%" r="50%">
          <stop offset="0%" style={{ stopColor: "var(--color-ink)", stopOpacity: 0.34 }} />
          <stop offset="45%" style={{ stopColor: "var(--color-ink)", stopOpacity: 0.2 }} />
          <stop offset="75%" style={{ stopColor: "var(--color-ink)", stopOpacity: 0.05 }} />
          <stop offset="100%" style={{ stopColor: "var(--color-ink)", stopOpacity: 0 }} />
        </radialGradient>
        <linearGradient id="orbit-arc" gradientUnits="userSpaceOnUse" x1={CENTER.x - GAUGE_R} y1="0" x2={CENTER.x + GAUGE_R} y2="0">
          <stop offset="0%" style={{ stopColor: gaugeColor }} />
          <stop offset="100%" style={{ stopColor: gaugeColor, stopOpacity: 0.6 }} />
        </linearGradient>
        <clipPath id="orbit-above-baseline">
          <rect x="0" y="0" width={DIAL_W} height={CENTER.y} />
        </clipPath>
      </defs>

      {/* Decorative backdrop — rings, spokes, tick arc. Never load-bearing data. */}
      <g aria-hidden="true" clipPath="url(#orbit-above-baseline)">
        <circle cx={CENTER.x} cy={CENTER.y} r={GLOW_R} fill="url(#orbit-glow)" style={{ opacity: "var(--orbit-glow-strength, 1)" }} />
        {RINGS.map((r) => (
          <circle key={r} cx={CENTER.x} cy={CENTER.y} r={r} fill="none" stroke="var(--color-line-strong)" strokeOpacity="0.3" />
        ))}
        {Array.from({ length: 85 }, (_, i) => {
          const angle = 180 + (180 * i) / 84;
          const major = i % 7 === 0;
          const a = polar(CENTER.x, CENTER.y, TICK_R.from, angle);
          const b = polar(CENTER.x, CENTER.y, major ? TICK_R.major : TICK_R.minor, angle);
          return (
            <line key={i} x1={a.x} y1={a.y} x2={b.x} y2={b.y} stroke="var(--color-line-strong)" strokeOpacity={major ? 0.8 : 0.4} />
          );
        })}
        {placed.map(({ signal, x, y }) => (
          <line key={signal.panelId} x1={CENTER.x} y1={CENTER.y} x2={x} y2={y} stroke="var(--color-line-strong)" strokeOpacity="0.45" strokeDasharray="2 5" />
        ))}
      </g>

      {worst && (
        <line
          x1={CENTER.x + ((worst.x - CENTER.x) / Math.hypot(worst.x - CENTER.x, worst.y - CENTER.y)) * (GAUGE_R + 8)}
          y1={CENTER.y + ((worst.y - CENTER.y) / Math.hypot(worst.x - CENTER.x, worst.y - CENTER.y)) * (GAUGE_R + 8)}
          x2={worst.x}
          y2={worst.y}
          stroke={LEVEL_FILL[signalLevel(worst.signal)]}
          strokeWidth="1.5"
        />
      )}

      {/* The half-disc the number sits in, with the gauge and its halo inset. */}
      <path d={`M${CENTER.x - DISC_R},${CENTER.y} A${DISC_R},${DISC_R} 0 0 1 ${CENTER.x + DISC_R},${CENTER.y} Z`} fill="var(--color-surface)" />
      <path d={gaugeArc(0, 1)} fill="none" stroke="var(--color-sunken)" strokeWidth="16" />
      <path d={gaugeArc(0, Math.max(frac, 0.004))} fill="none" className="orbit-gauge-sweep" pathLength={1} stroke={gaugeColor} strokeOpacity="0.22" strokeWidth="32" strokeLinecap="round" />
      <path d={gaugeArc(0, Math.max(frac, 0.004))} fill="none" className="orbit-gauge-sweep" pathLength={1} stroke="url(#orbit-arc)" strokeWidth="16" strokeLinecap="round" />
      <g className="orbit-gauge-knob" style={{ ["--sweep" as string]: `${-GAUGE_SWEEP * frac}deg` }}>
        <circle cx={knob.x} cy={knob.y} r="7" fill="var(--color-ink)" stroke="var(--color-surface)" strokeWidth="2" />
      </g>
      <text x={CENTER.x} y={CENTER.y - 42} textAnchor="middle" className="fill-ink font-medium tracking-tight" style={{ fontSize: 50 }}>
        {pct.toFixed(1)}
        <tspan className="fill-muted font-normal" style={{ fontSize: 20 }} dx="3">
          %
        </tspan>
      </text>
      <text x={CENTER.x} y={CENTER.y - 18} textAnchor="middle" className="fill-muted" style={{ fontSize: 12 }}>
        devices reporting · {rangeLabel}
      </text>

      {placed.map(({ signal, isWorst, x, y }) => {
        const reading = nodeReading(signal);
        const color = LEVEL_FILL[signalLevel(signal)];
        const onRight = x > CENTER.x;
        const gap = isWorst ? LABEL.worstGap : LABEL.gap;
        return (
          <g key={signal.panelId} transform={`translate(${x}, ${y})`}>
            {isWorst ? (
              <circle r="24" fill={color} fillOpacity="0.18" stroke={color} strokeOpacity="0.7" />
            ) : (
              <circle r="18" fill="var(--color-surface)" stroke="var(--color-line)" />
            )}
            <circle r={isWorst ? 8 : 5.5} fill={color} />
            <foreignObject x={onRight ? gap : -gap - LABEL.width} y={-LABEL.height / 2} width={LABEL.width} height={LABEL.height}>
              <div className={"flex h-full items-center " + (onRight ? "justify-start" : "justify-end")}>
                <div
                  className={
                    "flex w-fit max-w-full flex-col rounded-[10px] px-2.5 py-1.5 leading-tight " +
                    (isWorst ? "bg-ink text-canvas" : "border border-line bg-surface/90 text-ink shadow-sm")
                  }
                >
                  <span className="line-clamp-2 text-[12.5px] font-medium" title={signal.title}>
                    {signal.title}
                  </span>
                  {reading && (
                    <span className={"mt-0.5 font-mono text-[11px] " + (isWorst ? "text-canvas/80" : "text-muted")}>{reading}</span>
                  )}
                </div>
              </div>
            </foreignObject>
          </g>
        );
      })}
    </svg>
  );
}

function Stat({ label, value, level }: { label: string; value: string; level?: Level }) {
  return (
    <div className="flex flex-col gap-1">
      <span className="text-[12px] text-muted @7xl:whitespace-nowrap">{label}</span>
      <span className="font-mono text-[22px] leading-none font-medium tabular-nums" style={{ color: level ? LEVEL_STATUS_INK[level] : "var(--color-ink)" }}>
        {value}
      </span>
    </div>
  );
}

export function OrbitChrome() {
  const panels = useDashboard((s) => s.dashboard.panels);
  const fleetId = useScope((s) => s.fleetId);
  const deviceId = useScope((s) => s.deviceId);
  const region = useScope((s) => s.region);
  const range = useScope((s) => s.range);
  const now = useScope((s) => s.now);
  const forcedFault = useUi((s) => s.forcedFault);

  const ctx = useMemo<ScopeContext>(() => ({ fleetId, deviceId, region, range, now }), [fleetId, deviceId, region, range, now]);

  const scopeWindow = useMemo(() => {
    const { from, to } = resolveRange(range, ctx.now);
    return { fleetId, deviceId: deviceId ?? undefined, region: region ?? undefined, from, to };
  }, [fleetId, deviceId, region, range, ctx.now]);

  const heartbeatRequest = useMemo<QueryRequest>(
    () => ({ mode: "snapshot", stream: HEARTBEAT_STREAM, fields: [HEARTBEAT_FIELD], aggregation: "last", seriesLimit: 1, ...scopeWindow }),
    [scopeWindow],
  );
  const { result: heartbeat } = useQuery(heartbeatRequest, [heartbeatRequest, forcedFault], HIGH_PRIORITY);

  const avgSoc = useFleetMean("battery", "soc_pct", scopeWindow);
  const avgSoh = useFleetMean("battery", "soh_pct", scopeWindow);
  // Charging now: devices whose latest vehicle mode is "charge", over the
  // whole fleet in scope (not the table-sized default row cap).
  const modeRequest = useMemo<QueryRequest>(
    () => ({ mode: "snapshot", stream: "vehicle", fields: ["mode"], seriesLimit: 5000, ...scopeWindow }),
    [scopeWindow],
  );
  const { result: modes } = useQuery(modeRequest, [modeRequest, forcedFault], HIGH_PRIORITY);
  // Enum readings arrive as indices into the catalog's value list.
  const chargeIndex = useMemo(() => {
    const field = getStream("vehicle")?.fields.find((f) => f.key === "mode");
    return field && field.kind === "enum" ? (field.values ?? []).indexOf("charge") : -1;
  }, []);
  const charging = modes.status === "ok" ? modes.rows.filter((r) => !r.stale && r.value === chargeIndex).length : null;

  const orbitPanels = useMemo(() => panels.filter((p) => p.layouts.orbit !== null), [panels]);
  const trackedPanels = useMemo(() => orbitPanels.filter((p) => effectiveThresholds(p).length > 0), [orbitPanels]);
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
  const summary = summarizeOrbit(liveSignals, trackedPanels.length);
  const noData = !pending && trackedPanels.length > 0 && liveSignals.length === 0;
  const worstSignal = liveSignals.find((s) => s.panelId === summary.worstPanelId) ?? null;

  const [copied, setCopied] = useState(false);
  const share = useCallback(() => {
    void navigator.clipboard.writeText(window.location.href).then(() => {
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    });
  }, []);
  const scrollToRootCause = useCallback(() => {
    arriveAt(document.getElementById("orbit-root-cause"));
  }, []);
  /** Panels carry no DOM id, but each section is labelled "<title>, row …". */
  const scrollToPanel = useCallback((title: string) => {
    const el = Array.from(document.querySelectorAll<HTMLElement>("[aria-label]")).find((n) =>
      n.getAttribute("aria-label")?.startsWith(`${title}, row`),
    );
    arriveAt(el);
  }, []);

  const budget = heartbeat.status === "ok" ? reportingBudget(heartbeat.freshness) : null;
  const fmt = (v: number | null, suffix: string, digits = 0) => (v === null ? "—" : `${v.toFixed(digits)}${suffix}`);
  const pctText = (v: number | null) => fmt(v, "%", 0);

  // A container, not the viewport, decides the layout: the sidebar (or the
  // 64px rail) always leaves the page narrower than the window, and two
  // absolutely placed text columns over the dial only fit when the page itself
  // is wide. Below that the text stacks and the dial flows underneath.
  const headline = pending ? `Reading ${trackedPanels.length} panel${trackedPanels.length === 1 ? "" : "s"}…` : summary.headline;
  // The headline is computed, so it can be a few words or two sentences' worth;
  // a long one steps down a size to stay within a few lines.
  const headlineSize = headline.length > 40 ? "long" : "short";

  return (
    <section className="@container relative mb-6" aria-label="Fleet overview">
      {trackedPanels.map((spec) => (
        <OrbitSignalProbe key={spec.id} spec={spec} ctx={ctx} onSignal={handleSignal} onSettle={handleSettle} />
      ))}

      <div className="relative flex flex-col @6xl:block @6xl:min-h-[460px]">
        <div className="pointer-events-none order-3 mt-6 flex justify-center @6xl:absolute @6xl:inset-x-0 @6xl:bottom-0 @6xl:mt-0">
          <div className="w-full max-w-[1000px] @6xl:max-w-[900px]">
            {budget ? (
              <OrbitDial
                pct={budget.reportingPct}
                label={`${budget.reportingPct.toFixed(1)} percent of devices reporting`}
                rangeLabel={range}
                signals={liveSignals}
                worstId={summary.worstPanelId}
              />
            ) : (
              <p className="pointer-events-auto py-40 text-center text-[12px] text-muted">
                {heartbeat.status === "loading"
                  ? "Loading fleet health…"
                  : heartbeat.status === "error"
                    ? "Fleet health unavailable"
                    : "No devices in scope"}
              </p>
            )}
          </div>
        </div>

        {/* Left column: headline, actions, the three KPIs. */}
        <div className="relative z-10 order-1 flex flex-col @6xl:absolute @6xl:inset-y-0 @6xl:left-0 @6xl:w-[320px] @6xl:justify-between">
          <div>
            <h2
              data-size={headlineSize}
              className={
                "max-w-[26ch] leading-[1.12] font-medium tracking-tight text-balance text-ink " +
                (headlineSize === "long" ? "text-[27px] @6xl:text-[32px]" : "text-[36px]")
              }
            >
              {headline}
            </h2>
            <p className="mt-3 text-[13px] leading-relaxed text-muted">
              {pending
                ? "Checking thresholds…"
                : `${trackedPanels.length} of ${orbitPanels.length} panel${orbitPanels.length === 1 ? "" : "s"} in this view define a threshold to watch.`}
            </p>
            <div className="mt-4 flex gap-2">
              <button
                type="button"
                onClick={scrollToRootCause}
                className="min-h-[36px] rounded-full bg-ink px-5 text-[13px] font-semibold text-canvas hover:opacity-90"
              >
                Investigate <Icon name="send" className="ml-1.5 inline-block rotate-45 text-[12px]" />
              </button>
              {/* Hidden for now (SHOW_SHARE in app/featureFlags.ts); set it to true to bring it back. */}
              {SHOW_SHARE && (
                <button
                  type="button"
                  onClick={share}
                  className="min-h-[36px] rounded-full border border-line-strong px-4 text-[13px] text-ink hover:bg-sunken"
                >
                  <Icon name="share" className="mr-1.5 text-[12px]" />
                  {copied ? "Copied" : "Share"}
                </button>
              )}
            </div>
          </div>
          <div className="mt-6 flex items-end gap-8">
            <Stat label="Devices" value={budget ? String(budget.totalCount) : "—"} />
            <Stat label="Reporting" value={budget ? String(budget.totalCount - budget.staleCount) : "—"} />
            <Stat label="Panels watched" value={String(trackedPanels.length)} />
          </div>
        </div>

        {/* Right column: two stat triplets, top and bottom, as in the mock. */}
        <div className="relative z-10 order-2 mt-6 flex flex-col gap-6 @6xl:absolute @6xl:inset-y-0 @6xl:right-0 @6xl:mt-0 @6xl:w-[300px] @6xl:justify-between @6xl:text-right @7xl:w-[360px]">
          <div className="flex items-end justify-between gap-4 @6xl:justify-end @6xl:gap-7 @6xl:pt-8">
            <Stat label="Reporting target" value="99.5%" />
            <Stat label="Breaches" value={pending || noData ? "—" : String(summary.breachingCount)} level={!pending && liveSignals.length > 0 ? breachLevel(liveSignals) : undefined} />
            <Stat label="Silent devices" value={budget ? String(budget.staleCount) : "—"} level={budget ? reportingLevel(budget.reportingPct) : undefined} />
          </div>
          <div className="flex items-end justify-between gap-4 @6xl:justify-end @6xl:gap-5">
            <Stat label="Average charge" value={pctText(avgSoc)} />
            <Stat label="Average battery health" value={pctText(avgSoh)} />
            <Stat label="Charging now" value={charging === null ? "—" : String(charging)} />
          </div>
        </div>
      </div>

      <div id="orbit-root-cause" className="card-edge mt-5 rounded-[var(--radius-panel)] px-6 py-5">
        <p className="mb-2 flex items-center gap-2 text-[13px] font-medium text-ink">
          <span className="grid size-6 place-items-center rounded-full bg-accent-weak text-[11px]">
            <Icon name="sparkle" className="text-accent-mark" />
          </span>
          Root cause
          <span className="text-[12px] font-normal text-muted">
            · analysed {liveSignals.length} signal{liveSignals.length === 1 ? "" : "s"}
          </span>
        </p>
        <p className="max-w-[90ch] text-[16px] leading-relaxed text-ink">{summary.rootCause ?? (noData ? "Nothing to analyse: the panels with thresholds returned no data." : "Nothing above a threshold right now.")}</p>
        <div className="mt-3 flex flex-wrap gap-2">
          {(
            [
              { text: noData ? "No threshold data" : `${summary.breachingCount} panel${summary.breachingCount === 1 ? "" : "s"} breaching`, level: liveSignals.length > 0 ? breachLevel(liveSignals) : undefined },
              budget ? { text: `${budget.staleCount} devices silent`, level: reportingLevel(budget.reportingPct) } : null,
              // The worst panel's reading is coloured by its own level, so the chip says how bad.
              worstSignal && nodeReading(worstSignal) ? { text: `${worstSignal.title} ${nodeReading(worstSignal)}`, level: signalLevel(worstSignal) } : null,
            ] as Array<{ text: string; level?: Level } | null>
          )
            .filter((c): c is { text: string; level?: Level } => c !== null)
            .map((chip) => (
              <Chip key={chip.text} dot={chip.level ? LEVEL_FILL[chip.level] : false} tone={chip.level && chip.level !== "ok" ? chip.level : "neutral"}>
                {chip.text}
              </Chip>
            ))}
        </div>
        <div className="mt-4 flex flex-wrap gap-2">
          {worstSignal && (
            <button
              type="button"
              onClick={() => scrollToPanel(worstSignal.title)}
              className="min-h-[36px] rounded-full bg-ink px-5 text-[13px] font-medium text-canvas hover:opacity-90"
            >
              Open {worstSignal.title}
            </button>
          )}
          <button
            type="button"
            onClick={() => scrollToPanel("Devices by last reading")}
            className="min-h-[36px] rounded-full border border-line-strong px-4 text-[13px] text-ink hover:bg-sunken"
          >
            View devices
          </button>
        </div>
      </div>
    </section>
  );
}
