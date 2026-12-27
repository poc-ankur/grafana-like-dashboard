/**
 * Ledger's chrome logic (docs/ui-revamp-plan.md P7) — the two-line headline
 * and which panel becomes the hero chart. Reuses Orbit's panel-signal shape
 * and worst-signal ranking (orbitChrome.ts) since both views ask the same
 * question — "what, if anything, needs attention right now" — just say it in
 * a different voice: Orbit's is one line about a warm spot, Ledger's is a
 * weekly-report sentence plus a dominant chart of the one thing worth
 * dwelling on.
 */

import { countBreaching, noDataLine, pickWorstSignal, reportingLevel, type Level, type OrbitSignal, type ReportingBudget } from "./orbitChrome";

export interface LedgerSummary {
  headline: string;
  subheadline: string;
  breachingCount: number;
  /** The panel the hero chart should draw — the worst breaching signal, or
   *  (when nothing is breaching) the first tracked one, so the chart is
   *  never empty just because the fleet is healthy. Null only when there is
   *  nothing tracked at all. */
  heroPanelId: string | null;
}

export function summarizeLedger(signals: OrbitSignal[], budget: ReportingBudget, tracked = signals.length): LedgerSummary {
  const breachingCount = countBreaching(signals);
  const worst = pickWorstSignal(signals);
  const hero = worst ?? signals[0] ?? null;

  const headline = `Fleet held ${budget.reportingPct.toFixed(1)}% reporting this window.`;

  let subheadline: string;
  if (signals.length === 0) {
    subheadline = tracked > 0 ? noDataLine(tracked) : "No panels with thresholds to watch yet.";
  } else if (breachingCount === 0) {
    subheadline = `All ${signals.length} tracked panel${signals.length === 1 ? "" : "s"} stayed within their thresholds.`;
  } else if (worst) {
    subheadline = `${breachingCount} panel${breachingCount === 1 ? "" : "s"} crossed a threshold — worst is ${worst.title}.`;
  } else {
    subheadline = `${breachingCount} panel${breachingCount === 1 ? "" : "s"} crossed a threshold.`;
  }

  return { headline, subheadline, breachingCount, heroPanelId: hero?.panelId ?? null };
}

export interface HealthPart {
  key: "reporting" | "battery" | "charge" | "thermal";
  label: string;
  /** 0–100, already a percentage of "how good". */
  pct: number;
}

export interface FleetHealthScore {
  /** Mean of the available parts, rounded; null when none could be read. */
  score: number | null;
  parts: HealthPart[];
}

const clampPct = (n: number) => Math.min(Math.max(n, 0), 100);

/** How much room a temperature has before its critical line, as 0–100: 100 at
 *  the field's floor, 0 at (or past) the critical value. */
export function thermalHeadroomPct(tempC: number, critC: number, floorC: number): number {
  const span = critC - floorC;
  if (span <= 0) return 0;
  return clampPct(((critC - tempC) / span) * 100);
}

/**
 * Ledger's "Fleet health" score — the fleet analogue of the mock's composite
 * of four golden signals. It is a plain, inspectable mean of whichever of
 * four 0–100 readings could actually be read (reporting share, state of
 * health, state of charge, thermal headroom): a missing reading is left out,
 * never counted as zero or filled in, so the score cannot flatter or punish
 * the fleet for a query that is still loading.
 */
export function fleetHealthScore(inputs: {
  reportingPct: number | null;
  sohPct: number | null;
  socPct: number | null;
  thermalPct: number | null;
}): FleetHealthScore {
  const candidates: Array<[HealthPart["key"], string, number | null]> = [
    ["reporting", "Reporting", inputs.reportingPct],
    ["battery", "Battery health", inputs.sohPct],
    ["charge", "Charge", inputs.socPct],
    ["thermal", "Thermal headroom", inputs.thermalPct],
  ];
  const parts: HealthPart[] = candidates.flatMap(([key, label, v]) => (v === null ? [] : [{ key, label, pct: clampPct(v) }]));
  const score = parts.length === 0 ? null : Math.round(parts.reduce((sum, p) => sum + p.pct, 0) / parts.length);
  return { score, parts };
}

/** The composite score's colour: 80+ is healthy, 60–79 needs a look, below 60
 *  is trouble. Judgement cut-offs, kept here so the ring and its caption agree. */
export function scoreLevel(score: number): Level {
  if (score >= 80) return "ok";
  return score >= 60 ? "warn" : "crit";
}

/**
 * Whether one component of the score is good or bad — or neither. Charge is
 * deliberately `null`: a fleet at 50% charge is not unhealthy, so colouring it
 * would assert something the data does not say. Reporting uses the shared
 * reporting rule; state of health and thermal headroom are "higher is better".
 */
export function partLevel(key: HealthPart["key"], pct: number): Level | null {
  switch (key) {
    case "reporting":
      return reportingLevel(pct);
    case "battery":
      return pct >= 90 ? "ok" : pct >= 80 ? "warn" : "crit";
    case "thermal":
      return pct >= 50 ? "ok" : pct >= 20 ? "warn" : "crit";
    case "charge":
      return null;
  }
}
