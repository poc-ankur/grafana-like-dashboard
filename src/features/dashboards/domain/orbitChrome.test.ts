import { describe, expect, it } from "vitest";
import type { PanelStats } from "../../../shared/analytics/stats";
import type { Freshness } from "../../../shared/query/types";
import { breachLevel, countBreaching, hasPendingSignals, pickWorstSignal, reportingBudget, reportingLevel, signalLevel, summarizeOrbit, type OrbitSignal } from "./orbitChrome";

function stats(partial: Partial<PanelStats>): PanelStats {
  return {
    series: [],
    outliers: [],
    breaches: [],
    freshness: { lastAt: 0, expectedEverySec: 10, stale: false, staleCount: 0, totalCount: 10 },
    rowsOverThreshold: 0,
    rowCount: 10,
    ...partial,
  };
}

function signal(partial: Partial<OrbitSignal> & { stats: PanelStats }): OrbitSignal {
  return { panelId: "p1", title: "Panel", decimals: 1, series: [], ...partial };
}

describe("summarizeOrbit", () => {
  it("reports steady when every tracked panel is clean", () => {
    const signals = [signal({ panelId: "a", title: "A", stats: stats({}) }), signal({ panelId: "b", title: "B", stats: stats({}) })];
    const summary = summarizeOrbit(signals);
    expect(summary.headline).toBe("Steady across 2 tracked panels.");
    expect(summary.rootCause).toBeNull();
    expect(summary.worstPanelId).toBeNull();
    expect(summary.breachingCount).toBe(0);
  });

  it("says so honestly when there is nothing to track yet", () => {
    const summary = summarizeOrbit([]);
    expect(summary.headline).toBe("Steady — no panels with thresholds to watch yet.");
    expect(summary.rootCause).toBeNull();
  });

  it("names the one warm spot when exactly one panel is breaching", () => {
    const signals = [
      signal({
        panelId: "hot",
        title: "Pack temperature",
        unit: "°C",
        stats: stats({ breaches: [{ key: "k", level: "crit", threshold: 60, firstAt: Date.now() - 60_000, peak: 72 }] }),
      }),
      signal({ panelId: "cool", title: "Cabin temperature", stats: stats({}) }),
    ];
    const summary = summarizeOrbit(signals);
    expect(summary.headline).toBe("Steady, with one warm spot: Pack temperature.");
    expect(summary.worstPanelId).toBe("hot");
    expect(summary.rootCause).toContain("Pack temperature crossed the critical limit of 60.0 °C");
    expect(summary.rootCause).toContain("peaking at 72.0 °C");
  });

  it("counts multiple breaching panels and still names the single worst", () => {
    const signals = [
      signal({ panelId: "warn-only", title: "Motor temp", stats: stats({ breaches: [{ key: "k", level: "warn", threshold: 50, firstAt: 1, peak: 55 }] }) }),
      signal({
        panelId: "crit-one",
        title: "Pack temperature",
        stats: stats({ breaches: [{ key: "k", level: "crit", threshold: 60, firstAt: 1, peak: 80 }] }),
      }),
    ];
    const summary = summarizeOrbit(signals);
    expect(summary.headline).toBe("2 panels have crossed a threshold; worst is Pack temperature.");
    expect(summary.worstPanelId).toBe("crit-one");
    expect(summary.breachingCount).toBe(2);
  });

  it("falls back to a snapshot root cause when the worst signal has no time-series breach", () => {
    const signals = [signal({ panelId: "snap", title: "Devices by last reading", stats: stats({ rowsOverThreshold: 4, rowCount: 40 }) })];
    const summary = summarizeOrbit(signals);
    expect(summary.rootCause).toBe("4 of 40 devices in Devices by last reading are currently above a threshold.");
  });

  it("a critical breach always outranks a warning one", () => {
    const warn = signal({ panelId: "warn", title: "Warn panel", stats: stats({ breaches: [{ key: "k", level: "warn", threshold: 10, firstAt: 1, peak: 11 }] }) });
    const crit = signal({ panelId: "crit", title: "Crit panel", stats: stats({ breaches: [{ key: "k", level: "crit", threshold: 10, firstAt: 1, peak: 11 }] }) });
    expect(pickWorstSignal([warn, crit])?.panelId).toBe("crit");
    expect(pickWorstSignal([crit, warn])?.panelId).toBe("crit");
  });
});

describe("signalLevel", () => {
  it("reads crit, warn or ok in the same order summarizeOrbit ranks them", () => {
    const crit = signal({ stats: stats({ breaches: [{ key: "k", level: "crit", threshold: 1, firstAt: 1, peak: 2 }] }) });
    const warn = signal({ stats: stats({ breaches: [{ key: "k", level: "warn", threshold: 1, firstAt: 1, peak: 2 }] }) });
    const snapshotWarn = signal({ stats: stats({ rowsOverThreshold: 2 }) });
    const clean = signal({ stats: stats({}) });
    expect(signalLevel(crit)).toBe("crit");
    expect(signalLevel(warn)).toBe("warn");
    expect(signalLevel(snapshotWarn)).toBe("warn");
    expect(signalLevel(clean)).toBe("ok");
  });
});

describe("countBreaching", () => {
  it("counts only signals over a threshold, by breach or by rowsOverThreshold", () => {
    const clean = signal({ panelId: "clean", stats: stats({}) });
    const warnBreach = signal({ panelId: "warn", stats: stats({ breaches: [{ key: "k", level: "warn", threshold: 1, firstAt: 1, peak: 2 }] }) });
    const snapshotOver = signal({ panelId: "snap", stats: stats({ rowsOverThreshold: 3 }) });
    expect(countBreaching([clean])).toBe(0);
    expect(countBreaching([clean, warnBreach, snapshotOver])).toBe(2);
  });
});

describe("reportingBudget", () => {
  it("computes the share of devices currently reporting", () => {
    const freshness: Freshness = { lastAt: 0, expectedEverySec: 60, stale: false, staleCount: 59, totalCount: 1200 };
    const budget = reportingBudget(freshness);
    expect(budget.reportingPct).toBeCloseTo(95.08, 1);
    expect(budget.staleCount).toBe(59);
    expect(budget.totalCount).toBe(1200);
    expect(budget.withinTarget).toBe(false);
  });

  it("is within target once the reporting share clears it", () => {
    const freshness: Freshness = { lastAt: 0, expectedEverySec: 60, stale: false, staleCount: 1, totalCount: 1000 };
    expect(reportingBudget(freshness, 99).withinTarget).toBe(true);
  });

  it("reads as fully healthy when there are no devices in scope rather than dividing by zero", () => {
    const freshness: Freshness = { lastAt: 0, expectedEverySec: 60, stale: false, staleCount: 0, totalCount: 0 };
    const budget = reportingBudget(freshness);
    expect(budget.reportingPct).toBe(100);
    expect(budget.withinTarget).toBe(true);
  });
});

describe("reportingLevel", () => {
  it("is green only at the target, amber in the nineties, red below 90%", () => {
    expect(reportingLevel(99.5)).toBe("ok");
    expect(reportingLevel(100)).toBe("ok");
    expect(reportingLevel(99.4)).toBe("warn");
    expect(reportingLevel(90)).toBe("warn");
    expect(reportingLevel(89.9)).toBe("crit");
  });
});

describe("breachLevel", () => {
  const crit = signal({ panelId: "c", stats: stats({ breaches: [{ key: "k", level: "crit", threshold: 60, firstAt: 0, peak: 70 }] }) });
  const warn = signal({ panelId: "w", stats: stats({ breaches: [{ key: "k", level: "warn", threshold: 50, firstAt: 0, peak: 55 }] }) });
  const clean = signal({ panelId: "o", stats: stats({}) });

  it("is red if any panel is critical, amber if the worst is a warning, green only when all are clear", () => {
    expect(breachLevel([clean, warn, crit])).toBe("crit");
    expect(breachLevel([clean, warn])).toBe("warn");
    expect(breachLevel([clean, clean])).toBe("ok");
  });
});

// Regression for the UI audit (E2): Ledger's chrome described the fleet from a
// partial set of signals on first paint — "no panels with thresholds to watch"
// while the probes were still loading. Pending must be knowable.
describe("hasPendingSignals", () => {
  it("is pending until every tracked panel has settled", () => {
    expect(hasPendingSignals(["a", "b"], new Set())).toBe(true);
    expect(hasPendingSignals(["a", "b"], new Set(["a"]))).toBe(true);
    expect(hasPendingSignals(["a", "b"], new Set(["a", "b"]))).toBe(false);
  });

  it("is never pending when nothing is tracked — that really is an empty dashboard", () => {
    expect(hasPendingSignals([], new Set())).toBe(false);
  });

  it("ignores settled panels that are no longer tracked", () => {
    expect(hasPendingSignals(["a"], new Set(["a", "gone"]))).toBe(false);
  });
});
