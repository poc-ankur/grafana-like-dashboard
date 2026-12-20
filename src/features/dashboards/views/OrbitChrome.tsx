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
import { useScope } from "../../scope/data/scopeStore";
import { useUi } from "../../../app/uiStore";
import { SHOW_SHARE } from "../../../app/featureFlags";
import { useQuery } from "../../../shared/query/useQuery";
import { HIGH_PRIORITY } from "../../../shared/query/queryClient";
import { effectiveThresholds } from "../domain/panelSpec";
import { formatValue, resolveRange } from "../../../shared/time";
import type { QueryRequest } from "../../../shared/query/types";
import { breachLevel, hasPendingSignals, reportingBudget, reportingLevel, signalLevel, summarizeOrbit, type Level, type OrbitSignal } from "../domain/orbitChrome";
import type { ScopeContext } from "../domain/panelQuery";
import { LEVEL_COLOR, LEVEL_FILL, LEVEL_STATUS_INK } from "../../../shared/charts/types/helpers";
import { getStream } from "../../../shared/catalog/streams";
import { OrbitSignalProbe } from "./OrbitSignalProbe";
import { useFleetMean } from "./useFleetMean";
import { Icon } from "../../../shared/ui/Icon";

// A heartbeat stream every device carries, independent of which panels a
// user happens to have in Orbit's grid — the dial stays present even on a
// brand-new dashboard with nothing tracked yet.
const HEARTBEAT_STREAM = "device_shadow";
const HEARTBEAT_FIELD = "online";

// Dial geometry, in SVG user units. Measured off the Ember Orbit mock
// (centre at the hero's bottom edge, nodes on two rings at ~222 and ~278,
// tick arc just outside) so the proportions match rather than merely rhyme.
const DIAL_W = 1000;
const DIAL_H = 440;
const CENTER = { x: 500, y: 440 };
const DISC_R = 122;
const GAUGE_R = 108;
const RINGS = [222, 278, 336];
const GAUGE_START = 160;
const GAUGE_SWEEP = 220;

// Where signals sit, as points in the dial's own units. The worst one always
// takes the first (upper right, like the mock's highlighted node). Every slot
// keeps clear of the two text columns that overlay the dial (left x < ~330,
// and the right-hand stats), and labels sit centred above their dot, so no
// label can run under the headline, the buttons or a stat — the failure a
// ring-based placement had once nodes crowded the left edge.
interface Slot {
  x: number;
  y: number;
}
const WORST_SLOT: Slot = { x: 620, y: 190 };
const OTHER_SLOTS: Slot[] = [
  { x: 461, y: 221 },
  { x: 740, y: 250 },
  { x: 430, y: 115 },
  { x: 600, y: 75 },
  { x: 570, y: 305 },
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
  const placed = ordered.slice(0, OTHER_SLOTS.length + 1).map((signal, i) => {
    const isWorst = signal.panelId === worstId;
    const slot = isWorst ? WORST_SLOT : OTHER_SLOTS[(worstId ? i - 1 : i) % OTHER_SLOTS.length]!;
    return { signal, isWorst, slot, x: slot.x, y: slot.y };
  });
  const worst = placed.find((p) => p.isWorst);

  return (
    <svg viewBox={`0 0 ${DIAL_W} ${DIAL_H}`} className="block h-auto w-full" role="img" aria-label={label}>
      <defs>
        <radialGradient id="orbit-glow" cx="50%" cy="100%" r="60%">
          <stop offset="0%" style={{ stopColor: "var(--color-ink)", stopOpacity: 0.16 }} />
          <stop offset="70%" style={{ stopColor: "var(--color-ink)", stopOpacity: 0.04 }} />
          <stop offset="100%" style={{ stopColor: "var(--color-ink)", stopOpacity: 0 }} />
        </radialGradient>
      </defs>

      {/* Decorative backdrop — rings, spokes, tick arc. Never load-bearing data. */}
      <g aria-hidden="true">
        <circle cx={CENTER.x} cy={CENTER.y} r={RINGS[2]! + 10} fill="url(#orbit-glow)" />
        {RINGS.map((r, i) => (
          <circle
            key={r}
            cx={CENTER.x}
            cy={CENTER.y}
            r={r}
            fill="none"
            stroke="var(--color-line)"
            strokeWidth="1"
            strokeDasharray={i === 1 ? "2 6" : undefined}
          />
        ))}
        {Array.from({ length: 61 }, (_, i) => {
          const angle = 190 + (160 * i) / 60;
          const major = i % 5 === 0;
          const a = polar(CENTER.x, CENTER.y, RINGS[2]! + 22, angle);
          const b = polar(CENTER.x, CENTER.y, RINGS[2]! + (major ? 38 : 31), angle);
          return <line key={i} x1={a.x} y1={a.y} x2={b.x} y2={b.y} stroke="var(--color-line-strong)" strokeWidth="1" />;
        })}
        {placed.map(({ signal, x, y }) => (
          <line key={signal.panelId} x1={CENTER.x} y1={CENTER.y} x2={x} y2={y} stroke="var(--color-line)" strokeDasharray="2 5" />
        ))}
      </g>

      {worst && (
        <line
          x1={CENTER.x + ((worst.x - CENTER.x) / Math.hypot(worst.x - CENTER.x, worst.y - CENTER.y)) * (GAUGE_R + 8)}
          y1={CENTER.y + ((worst.y - CENTER.y) / Math.hypot(worst.x - CENTER.x, worst.y - CENTER.y)) * (GAUGE_R + 8)}
          x2={worst.x}
          y2={worst.y}
          stroke={LEVEL_COLOR[signalLevel(worst.signal)]}
          strokeWidth="1.5"
        />
      )}

      {/* The white half-disc the number sits in. */}
      <path d={`M${CENTER.x - DISC_R},${CENTER.y} A${DISC_R},${DISC_R} 0 0 1 ${CENTER.x + DISC_R},${CENTER.y} Z`} fill="var(--color-surface)" />
      <path d={gaugeArc(0, 1)} fill="none" stroke="var(--color-sunken)" strokeWidth="14" strokeLinecap="round" />
      <path d={gaugeArc(0, Math.max(frac, 0.004))} fill="none" stroke={gaugeColor} strokeWidth="14" strokeLinecap="round" />
      <circle cx={knob.x} cy={knob.y} r="6" fill="var(--color-ink)" stroke="var(--color-surface)" strokeWidth="2" />
      {/* Sized to fit inside the arc: at this radius a 40-unit figure and its
          caption clear the ring by a few units, where the old 46-unit one ran into it. */}
      <text x={CENTER.x} y={CENTER.y - 46} textAnchor="middle" className="fill-ink font-medium" style={{ fontSize: 40 }}>
        {pct.toFixed(1)}
        <tspan className="fill-muted" style={{ fontSize: 18 }} dx="2">
          %
        </tspan>
      </text>
      <text x={CENTER.x} y={CENTER.y - 20} textAnchor="middle" className="fill-muted" style={{ fontSize: 12 }}>
        devices reporting · {rangeLabel}
      </text>

      {placed.map(({ signal, isWorst, x, y }) => {
        const level = signalLevel(signal);
        const reading = nodeReading(signal);
        const color = LEVEL_COLOR[level];
        return (
          <g key={signal.panelId} transform={`translate(${x}, ${y})`}>
            {isWorst && <circle r="26" fill={color} opacity="0.14" />}
            {isWorst && <circle r="18" fill="none" stroke={color} strokeOpacity="0.5" />}
            <circle r="17" fill="var(--color-surface)" stroke="var(--color-line)" />
            <circle r="5.5" fill={color} />
            <foreignObject x={-90} y={isWorst ? -76 : -66} width={180} height={46}>
              <div
                className={
                  "mx-auto flex w-fit max-w-full flex-col items-center rounded-[10px] px-2.5 py-1 text-center leading-tight " +
                  (isWorst ? "bg-ink text-canvas" : "border border-line bg-surface text-ink shadow-sm")
                }
                style={{ fontSize: 13 }}
              >
                <span className="max-w-full truncate font-medium">{signal.title}</span>
                {reading && (
                  <span className={"" + (isWorst ? "text-canvas/80" : "text-muted")} style={{ fontSize: 11 }}>
                    {reading}
                  </span>
                )}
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
    <div className="flex flex-col gap-0.5">
      <span className="text-[12px] text-muted">{label}</span>
      <span className="font-mono text-[22px] font-semibold tabular-nums" style={{ color: level ? LEVEL_STATUS_INK[level] : "var(--color-ink)" }}>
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
  const tick = useScope((s) => s.tick);
  const forcedFault = useUi((s) => s.forcedFault);

  const ctx = useMemo<ScopeContext>(
    () => ({ fleetId, deviceId, region, range, now: Date.now() }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [fleetId, deviceId, region, range, tick],
  );

  const scopeWindow = useMemo(() => {
    const { from, to } = resolveRange(range, ctx.now);
    return { fleetId, deviceId: deviceId ?? undefined, region: region ?? undefined, from, to };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [fleetId, deviceId, region, range, ctx.now, forcedFault]);

  const heartbeatRequest = useMemo<QueryRequest>(
    () => ({ mode: "snapshot", stream: HEARTBEAT_STREAM, fields: [HEARTBEAT_FIELD], aggregation: "last", seriesLimit: 1, ...scopeWindow }),
    [scopeWindow],
  );
  const { result: heartbeat } = useQuery(heartbeatRequest, [heartbeatRequest], HIGH_PRIORITY);

  const avgSoc = useFleetMean("battery", "soc_pct", scopeWindow);
  const avgSoh = useFleetMean("battery", "soh_pct", scopeWindow);
  // Charging now: devices whose latest vehicle mode is "charge", over the
  // whole fleet in scope (not the table-sized default row cap).
  const modeRequest = useMemo<QueryRequest>(
    () => ({ mode: "snapshot", stream: "vehicle", fields: ["mode"], seriesLimit: 5000, ...scopeWindow }),
    [scopeWindow],
  );
  const { result: modes } = useQuery(modeRequest, [modeRequest], HIGH_PRIORITY);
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
  const handleSignal = useCallback((panelId: string, signal: OrbitSignal) => {
    setSignals((prev) => (prev[panelId] === signal ? prev : { ...prev, [panelId]: signal }));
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
  const summary = summarizeOrbit(liveSignals);
  const worstSignal = liveSignals.find((s) => s.panelId === summary.worstPanelId) ?? null;

  const [copied, setCopied] = useState(false);
  const share = useCallback(() => {
    void navigator.clipboard.writeText(window.location.href).then(() => {
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    });
  }, []);
  const scrollToRootCause = useCallback(() => {
    document.getElementById("orbit-root-cause")?.scrollIntoView({ behavior: "smooth", block: "center" });
  }, []);
  /** Panels carry no DOM id, but each section is labelled "<title>, row …". */
  const scrollToPanel = useCallback((title: string) => {
    const el = Array.from(document.querySelectorAll<HTMLElement>("[aria-label]")).find((n) =>
      n.getAttribute("aria-label")?.startsWith(`${title}, row`),
    );
    el?.scrollIntoView({ behavior: "smooth", block: "center" });
    el?.focus({ preventScroll: true });
  }, []);

  const budget = heartbeat.status === "ok" ? reportingBudget(heartbeat.freshness) : null;
  const fmt = (v: number | null, suffix: string, digits = 0) => (v === null ? "—" : `${v.toFixed(digits)}${suffix}`);
  const pctText = (v: number | null) => fmt(v, "%", 0);

  // A container, not the viewport, decides the layout: the sidebar (or the
  // 64px rail) always leaves the page narrower than the window, and two
  // absolutely placed 300px columns over the dial only fit when the page itself
  // is wide. Below that the text stacks and the dial flows underneath.
  return (
    <section className="@container relative mb-6" aria-label="Fleet overview">
      {trackedPanels.map((spec) => (
        <OrbitSignalProbe key={spec.id} spec={spec} ctx={ctx} onSignal={handleSignal} onSettle={handleSettle} />
      ))}

      <div className="relative flex flex-col @5xl:block @5xl:min-h-[470px]">
        <div className="pointer-events-none order-3 mt-6 flex justify-center @5xl:absolute @5xl:inset-x-0 @5xl:bottom-0 @5xl:mt-0">
          <div className="w-full max-w-[1000px]">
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

        {/* Left column: breadcrumb, headline, actions, the three KPIs. */}
        <div className="relative z-10 order-1 flex flex-col @5xl:absolute @5xl:inset-y-0 @5xl:left-0 @5xl:w-[300px] @5xl:justify-between">
          <div>
            <p className="text-[12px] text-muted">
              {fleetId} / {deviceId ?? "all devices"} / {region ?? "all regions"}
            </p>
            <h2 className="mt-3 max-w-[22ch] text-[30px] leading-[1.1] font-semibold tracking-tight text-balance text-ink @5xl:text-[32px]">
              {pending ? `Reading ${trackedPanels.length} panel${trackedPanels.length === 1 ? "" : "s"}…` : summary.headline}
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
                className="min-h-[36px] rounded-full bg-accent px-4 text-[13px] font-medium text-accent-ink hover:opacity-90"
              >
                Investigate <Icon name="arrowOut" className="ml-1 text-[12px]" />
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
          <div className="mt-6 flex gap-6">
            <Stat label="Devices" value={budget ? String(budget.totalCount) : "—"} />
            <Stat label="Reporting" value={budget ? String(budget.totalCount - budget.staleCount) : "—"} />
            <Stat label="Panels watched" value={String(trackedPanels.length)} />
          </div>
        </div>

        {/* Right column: two stat triplets, top and bottom, as in the mock. */}
        <div className="relative z-10 order-2 mt-6 flex flex-col gap-6 @5xl:absolute @5xl:inset-y-0 @5xl:right-0 @5xl:mt-0 @5xl:w-[300px] @5xl:justify-between @5xl:py-0">
          <div className="flex justify-between gap-4 @5xl:pt-14">
            <Stat label="Reporting target" value="99.5%" />
            <Stat label="Breaches" value={pending ? "—" : String(summary.breachingCount)} level={!pending && liveSignals.length > 0 ? breachLevel(liveSignals) : undefined} />
            <Stat label="Silent devices" value={budget ? String(budget.staleCount) : "—"} level={budget ? reportingLevel(budget.reportingPct) : undefined} />
          </div>
          <div className="flex justify-between gap-4">
            <Stat label="Avg SOC" value={pctText(avgSoc)} />
            <Stat label="Avg SOH" value={pctText(avgSoh)} />
            <Stat label="Charging now" value={charging === null ? "—" : String(charging)} />
          </div>
        </div>
      </div>

      <div
        id="orbit-root-cause"
        className="card-edge mt-5 rounded-[var(--radius-panel)] px-5 py-4"
        style={{ ["--card-fill" as string]: "linear-gradient(135deg, var(--color-accent-weak), var(--color-surface) 70%)" }}
      >
        <p className="mb-1 flex items-center gap-2 text-[13px] font-medium text-ink">
          <Icon name="sparkle" className="text-accent-mark" />
          Root cause
          <span className="text-[12px] font-normal text-muted">
            · analysed {liveSignals.length} signal{liveSignals.length === 1 ? "" : "s"}
          </span>
        </p>
        <p className="text-[14px] leading-relaxed text-ink">{summary.rootCause ?? "Nothing above a threshold right now."}</p>
        <div className="mt-3 flex flex-wrap gap-2">
          {(
            [
              { text: `${summary.breachingCount} panel${summary.breachingCount === 1 ? "" : "s"} breaching`, level: liveSignals.length > 0 ? breachLevel(liveSignals) : undefined },
              budget ? { text: `${budget.staleCount} devices silent`, level: reportingLevel(budget.reportingPct) } : null,
              // The worst panel's reading is coloured by its own level, so the chip says how bad.
              worstSignal && nodeReading(worstSignal) ? { text: `${worstSignal.title} ${nodeReading(worstSignal)}`, level: signalLevel(worstSignal) } : null,
            ] as Array<{ text: string; level?: Level } | null>
          )
            .filter((c): c is { text: string; level?: Level } => c !== null)
            .map((chip) => (
              <span
                key={chip.text}
                className="inline-flex items-center gap-1.5 rounded-full border border-line bg-surface/70 px-2.5 py-1 text-[12px] text-ink"
              >
                {chip.level && <span aria-hidden="true" className="size-1.5 rounded-full" style={{ background: LEVEL_FILL[chip.level] }} />}
                {chip.text}
              </span>
            ))}
        </div>
        <div className="mt-4 flex flex-wrap gap-2">
          {worstSignal && (
            <button
              type="button"
              onClick={() => scrollToPanel(worstSignal.title)}
              className="min-h-[36px] rounded-full bg-ink px-4 text-[13px] font-medium text-canvas hover:opacity-90"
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
