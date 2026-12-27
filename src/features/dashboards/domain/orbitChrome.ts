/**
 * Shared chrome logic for Orbit (P6) and Ledger (P7) — the headline, the
 * root-cause card and the reporting-health hero ring are all computed here,
 * from the same `PanelStats`/`Freshness` the assistant's "Investigate"
 * already uses (shared/analytics). None of it is stored: delete the panel
 * that fed a stat and the chrome just recomputes over what's left. Ledger's
 * own headline wording lives in `ledgerChrome.ts`, which reuses the signal
 * shape and ranking defined here rather than re-deriving it.
 */

import { ago, formatValue } from "../../../shared/time";
import { LEVEL_LABELS } from "../../../shared/query/labels";
import type { Freshness, Series } from "../../../shared/query/types";
import type { PanelStats } from "../../../shared/analytics/stats";

export interface OrbitSignal {
  panelId: string;
  title: string;
  unit?: string;
  decimals: number;
  stats: PanelStats;
  /** The panel's own resolved series — chrome that draws a chart (Ledger's
   *  hero) reads it from here rather than re-querying; chrome that only
   *  needs numbers (Orbit's) ignores it. */
  series: Series[];
}

export interface OrbitSummary {
  headline: string;
  rootCause: string | null;
  worstPanelId: string | null;
  /** How many tracked panels are currently over a threshold — the KPI strip's
   *  own number, kept here so it can never disagree with the headline. */
  breachingCount: number;
}

export interface ReportingBudget {
  reportingPct: number;
  staleCount: number;
  totalCount: number;
  withinTarget: boolean;
}

/** 2 = a critical breach, 1 = a warning breach or devices over threshold, 0 = clean. */
function severity(stats: PanelStats): 0 | 1 | 2 {
  if (stats.breaches.some((b) => b.level === "crit")) return 2;
  if (stats.breaches.some((b) => b.level === "warn")) return 1;
  if (stats.rowsOverThreshold > 0) return 1;
  return 0;
}

/** The same ranking `summarizeOrbit`/`pickWorstSignal` use, as the level a
 *  node actually renders in — so the orbit dial's dot colour can never
 *  disagree with which node the headline calls "worst". */
export function signalLevel(signal: OrbitSignal): "ok" | "warn" | "crit" {
  const score = severity(signal.stats);
  return score === 2 ? "crit" : score === 1 ? "warn" : "ok";
}

/** The single worst-ranked signal, or null when every tracked panel is clean. */
export function pickWorstSignal(signals: OrbitSignal[]): OrbitSignal | null {
  let worst: OrbitSignal | null = null;
  let worstScore = 0;
  for (const signal of signals) {
    const score = severity(signal.stats);
    if (score > worstScore) {
      worst = signal;
      worstScore = score;
    }
  }
  return worst;
}

/** How many tracked panels are currently over a threshold. */
export function countBreaching(signals: OrbitSignal[]): number {
  return signals.filter((s) => severity(s.stats) > 0).length;
}

/** Panels have thresholds, but none has readings to compare with them: not the
 *  same as having none to watch, and not a healthy fleet either. */
export function noDataLine(tracked: number): string {
  return tracked === 1 ? "The one panel with a threshold returned no data here." : `None of the ${tracked} panels with thresholds returned data here.`;
}

export function summarizeOrbit(signals: OrbitSignal[], tracked = signals.length): OrbitSummary {
  const breachingCount = countBreaching(signals);
  const worst = pickWorstSignal(signals);

  if (!worst || breachingCount === 0) {
    const headline =
      signals.length > 0
        ? `Steady across ${signals.length} tracked panel${signals.length === 1 ? "" : "s"}.`
        : tracked > 0
          ? noDataLine(tracked)
          : "Steady — no panels with thresholds to watch yet.";
    return { headline, rootCause: null, worstPanelId: null, breachingCount: 0 };
  }

  const headline =
    breachingCount === 1
      ? `Steady, with one warm spot: ${worst.title}.`
      : `${breachingCount} panels have crossed a threshold; worst is ${worst.title}.`;

  const breach = worst.stats.breaches.find((b) => b.level === "crit") ?? worst.stats.breaches.find((b) => b.level === "warn");
  const rootCause = breach
    ? `${worst.title} crossed the ${LEVEL_LABELS[breach.level]} limit of ${formatValue(breach.threshold, worst.unit, worst.decimals)}, starting ${ago(breach.firstAt)} and peaking at ${formatValue(breach.peak, worst.unit, worst.decimals)}.`
    : `${worst.stats.rowsOverThreshold} of ${worst.stats.rowCount} devices in ${worst.title} are currently above a threshold.`;

  return { headline, rootCause, worstPanelId: worst.panelId, breachingCount };
}

/** Share of devices in scope that are currently reporting, against a target —
 *  the fleet analogue of an error-budget radial (docs/ui-revamp-plan.md §4):
 *  "share of expected readings received", read from the one signal every
 *  stream already carries rather than a fabricated 30-day rollup we have no
 *  data for. */
export function reportingBudget(freshness: Freshness, targetPct = 99.5): ReportingBudget {
  const { totalCount, staleCount } = freshness;
  const reportingPct = totalCount > 0 ? ((totalCount - staleCount) / totalCount) * 100 : 100;
  return { reportingPct, staleCount, totalCount, withinTarget: reportingPct >= targetPct };
}

export type Level = "ok" | "warn" | "crit";

/**
 * Red / amber / green for the share of devices reporting. Green only when the
 * target is met, amber while still in the ninety-somethings, red below 90% —
 * the one rule the dial, the stats and every panel footer share, so the same
 * fleet can never be green in one place and amber in another.
 */
export function reportingLevel(reportingPct: number, targetPct = 99.5): Level {
  if (reportingPct >= targetPct) return "ok";
  return reportingPct >= 90 ? "warn" : "crit";
}

/** The worst level among tracked panels: red if any is critical, amber if any
 *  is merely over a warning, green only when every one is clear. */
export function breachLevel(signals: OrbitSignal[]): Level {
  let worst: Level = "ok";
  for (const signal of signals) {
    const level = signalLevel(signal);
    if (level === "crit") return "crit";
    if (level === "warn") worst = "warn";
  }
  return worst;
}

/**
 * True while any tracked panel's probe has not yet reported back (ok, empty or
 * error — anything but loading). Chrome must not describe the fleet from a
 * partial set of signals: before the first probe lands "no panels have a
 * threshold" is false, and saying it is the product misrepresenting its own
 * data. Settled, not ok, so a probe that errors does not hold the chrome in
 * "reading…" forever.
 */
export function hasPendingSignals(trackedIds: Iterable<string>, settled: ReadonlySet<string>): boolean {
  for (const id of trackedIds) if (!settled.has(id)) return true;
  return false;
}
