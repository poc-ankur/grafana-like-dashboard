import { describe, expect, it } from "vitest";
import { clusterPoints, type MarkerTone } from "./cluster";

const p = (id: string, x: number, tone: MarkerTone = "ok") => ({ id, x, y: 0.5, tone });

describe("clustering", () => {
  it("merges near points and keeps far ones apart, losing none", () => {
    const out = clusterPoints([p("a", 0.5), p("b", 0.50001), p("c", 0.9)], 1000);
    expect(out.map((c) => c.ids.length).sort()).toEqual([1, 2]);
  });

  it("separates them again when zoomed in", () => {
    const out = clusterPoints([p("a", 0.5), p("b", 0.501)], 1_000_000);
    expect(out).toHaveLength(2);
  });

  it("takes the colour of the worst member", () => {
    const [c] = clusterPoints([p("a", 0.5), p("b", 0.5, "crit"), p("c", 0.5, "warn")], 1000);
    expect(c!.tone).toBe("crit");
  });

  it("never lets a silent device set the colour, and counts it", () => {
    const [c] = clusterPoints([p("a", 0.5, "stale"), p("b", 0.5, "ok")], 1000);
    expect(c!.tone).toBe("ok");
    expect(c!.staleCount).toBe(1);
  });
});
