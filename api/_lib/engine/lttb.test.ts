import { describe, expect, it } from "vitest";
import { lttb } from "./lttb";
import type { Point } from "../../../src/shared/query/types";

function flatWithSpike(length: number, spikeAt: number, spikeValue: number): Point[] {
  return Array.from({ length }, (_, i) => [i * 1000, i === spikeAt ? spikeValue : 20] as Point);
}

describe("lttb", () => {
  it("returns the input untouched when it is already small enough", () => {
    const points = flatWithSpike(50, 10, 90);
    expect(lttb(points, 100)).toBe(points);
  });

  it("returns about the requested number of points", () => {
    const out = lttb(flatWithSpike(2000, 900, 90), 200);
    expect(out.length).toBe(200);
  });

  it("keeps the first and last point", () => {
    const points = flatWithSpike(2000, 900, 90);
    const out = lttb(points, 200);
    expect(out[0]).toEqual(points[0]);
    expect(out.at(-1)).toEqual(points.at(-1));
  });

  /**
   * The test that justifies choosing LTTB at all: taking every Nth point
   * would delete a two-sample thermal excursion, turning a correctness bug
   * into something that looks like a performance optimisation.
   */
  it("preserves an isolated spike that naive decimation would delete", () => {
    const points = flatWithSpike(2000, 901, 90);
    const out = lttb(points, 200);
    expect(out.some(([, v]) => v === 90)).toBe(true);

    const decimated = points.filter((_, i) => i % 10 === 0);
    expect(decimated.some(([, v]) => v === 90)).toBe(false);
  });

  it("keeps timestamps in order", () => {
    const out = lttb(flatWithSpike(1500, 700, 70), 150);
    for (let i = 1; i < out.length; i++) {
      expect(out[i]![0]).toBeGreaterThan(out[i - 1]![0]);
    }
  });
});
