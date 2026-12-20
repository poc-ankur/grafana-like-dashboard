import { describe, expect, it } from "vitest";
import type { PanelStats } from "../../../shared/analytics/stats";
import type { OrbitSignal } from "./orbitChrome";
import { fleetHealthScore, partLevel, scoreLevel, summarizeLedger, thermalHeadroomPct } from "./ledgerChrome";

const budget = { reportingPct: 98.3, staleCount: 20, totalCount: 1200, withinTarget: true };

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

describe("summarizeLedger", () => {
  it("says so honestly when there is nothing tracked yet", () => {
    const summary = summarizeLedger([], budget);
    expect(summary.headline).toBe("Fleet held 98.3% reporting this window.");
    expect(summary.subheadline).toBe("No panels with thresholds to watch yet.");
    expect(summary.breachingCount).toBe(0);
    expect(summary.heroPanelId).toBeNull();
  });

  it("reports every tracked panel within threshold as clean, heroing the first one", () => {
    const signals = [signal({ panelId: "a", title: "A", stats: stats({}) }), signal({ panelId: "b", title: "B", stats: stats({}) })];
    const summary = summarizeLedger(signals, budget);
    expect(summary.subheadline).toBe("All 2 tracked panels stayed within their thresholds.");
    expect(summary.breachingCount).toBe(0);
    expect(summary.heroPanelId).toBe("a");
  });

  it("names the worst breaching panel and heroes it", () => {
    const signals = [
      signal({ panelId: "quiet", title: "Quiet", stats: stats({}) }),
      signal({
        panelId: "hot",
        title: "Pack temperature",
        stats: stats({ breaches: [{ key: "k", level: "crit", threshold: 60, firstAt: 1, peak: 72 }] }),
      }),
    ];
    const summary = summarizeLedger(signals, budget);
    expect(summary.subheadline).toBe("1 panel crossed a threshold — worst is Pack temperature.");
    expect(summary.breachingCount).toBe(1);
    expect(summary.heroPanelId).toBe("hot");
  });
});

describe("fleetHealthScore", () => {
  it("is the rounded mean of the four readings", () => {
    const { score, parts } = fleetHealthScore({ reportingPct: 98, sohPct: 94, socPct: 50, thermalPct: 70 });
    expect(parts.map((p) => p.key)).toEqual(["reporting", "battery", "charge", "thermal"]);
    expect(score).toBe(78); // (98+94+50+70)/4 = 78
  });

  it("leaves a missing reading out rather than counting it as zero", () => {
    const { score, parts } = fleetHealthScore({ reportingPct: 90, sohPct: null, socPct: 70, thermalPct: null });
    expect(parts).toHaveLength(2);
    expect(score).toBe(80);
  });

  it("has no score at all when nothing could be read", () => {
    expect(fleetHealthScore({ reportingPct: null, sohPct: null, socPct: null, thermalPct: null }).score).toBeNull();
  });

  it("clamps readings into 0–100", () => {
    expect(fleetHealthScore({ reportingPct: 130, sohPct: -5, socPct: null, thermalPct: null }).score).toBe(50);
  });
});

describe("thermalHeadroomPct", () => {
  it("is 100 at the floor, 0 at the critical line and below zero clamps to 0", () => {
    expect(thermalHeadroomPct(18, 62, 18)).toBe(100);
    expect(thermalHeadroomPct(62, 62, 18)).toBe(0);
    expect(thermalHeadroomPct(70, 62, 18)).toBe(0);
    expect(thermalHeadroomPct(40, 62, 18)).toBe(50);
  });
});

describe("scoreLevel", () => {
  it("is green from 80, amber from 60, red below", () => {
    expect(scoreLevel(94)).toBe("ok");
    expect(scoreLevel(80)).toBe("ok");
    expect(scoreLevel(79)).toBe("warn");
    expect(scoreLevel(60)).toBe("warn");
    expect(scoreLevel(59)).toBe("crit");
  });
});

describe("partLevel", () => {
  it("never judges charge: a half-charged fleet is not an unhealthy one", () => {
    expect(partLevel("charge", 5)).toBeNull();
    expect(partLevel("charge", 100)).toBeNull();
  });

  it("judges reporting by the shared reporting rule", () => {
    expect(partLevel("reporting", 99.7)).toBe("ok");
    expect(partLevel("reporting", 95)).toBe("warn");
    expect(partLevel("reporting", 80)).toBe("crit");
  });

  it("treats battery health and thermal headroom as higher-is-better", () => {
    expect(partLevel("battery", 95)).toBe("ok");
    expect(partLevel("battery", 85)).toBe("warn");
    expect(partLevel("battery", 70)).toBe("crit");
    expect(partLevel("thermal", 60)).toBe("ok");
    expect(partLevel("thermal", 30)).toBe("warn");
    expect(partLevel("thermal", 10)).toBe("crit");
  });
});
