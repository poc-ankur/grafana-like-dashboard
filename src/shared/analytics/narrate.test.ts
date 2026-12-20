import { describe, expect, it } from "vitest";
import { computeStats, findBreaches, findOutliers } from "./stats";
import { narrateLocally } from "./narrate";
import type { Freshness, Series } from "../query/types";

const HOUR = 3_600_000;
const START = 1_700_000_000_000;

function rising(key: string, from: number, to: number, n = 24): Series {
  return {
    key,
    label: key,
    points: Array.from({ length: n }, (_, i) => [START + (i * HOUR) / n, from + ((to - from) * i) / (n - 1)] as const),
    lastAt: START + HOUR,
    stale: false,
    deviceCount: 10,
    staleCount: 0,
  };
}

const freshness: Freshness = {
  lastAt: START + HOUR,
  expectedEverySec: 10,
  stale: false,
  staleCount: 3,
  totalCount: 40,
};

describe("stats", () => {
  it("measures a rise as a positive delta and slope", () => {
    const stats = computeStats([rising("a", 40, 60)], [], freshness, []);
    expect(stats.series[0]!.delta).toBeCloseTo(20, 5);
    expect(stats.series[0]!.slopePerHour).toBeGreaterThan(0);
  });

  it("finds a breach only when the series actually crosses", () => {
    expect(findBreaches([rising("a", 40, 60)], [{ value: 55, level: "warn" }])).toHaveLength(1);
    expect(findBreaches([rising("a", 40, 50)], [{ value: 55, level: "warn" }])).toHaveLength(0);
  });

  it("flags an isolated spike as an outlier", () => {
    const series = rising("a", 40, 42);
    series.points[12] = [series.points[12]![0], 300];
    const outliers = findOutliers([series]);
    expect(outliers[0]!.value).toBe(300);
  });

  it("finds no outliers in a clean ramp", () => {
    expect(findOutliers([rising("a", 40, 60)])).toHaveLength(0);
  });
});

describe("narrateLocally", () => {
  /**
   * The point of the computed-stats design: every number in the sentence comes
   * from the data, so the summary cannot disagree with the chart.
   */
  it("states the real end value and the real delta", () => {
    const stats = computeStats([rising("a", 40, 60)], [], freshness, []);
    const text = narrateLocally(stats, "Pack temperature", "°C", 1);
    expect(text).toContain("60.0 °C");
    expect(text).toContain("20.0 °C");
    expect(text).toMatch(/rose/);
  });

  it("reports the breach and the excluded devices", () => {
    const stats = computeStats([rising("a", 40, 60)], [], freshness, [{ value: 55, level: "warn" }]);
    const text = narrateLocally(stats, "Pack temperature", "°C", 1);
    expect(text).toContain("55");
    expect(text).toContain("3 of 40 devices stopped reporting");
  });

  it("says held steady rather than inventing a direction", () => {
    const flat = rising("a", 50, 50);
    const stats = computeStats([flat], [], { ...freshness, staleCount: 0 }, []);
    expect(narrateLocally(stats, "SOC", "%", 1)).toContain("held steady");
  });
});
