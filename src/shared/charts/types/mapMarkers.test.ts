/** What the map draws from one step of a track, and how a trail breaks. */
import { describe, expect, it } from "vitest";
import { makeTrack } from "../../../test/trackFactory";
import { extent, markersAt, toneFill, trailRuns } from "./mapMarkers";

const limits = [{ value: 50, level: "warn" as const }, { value: 80, level: "crit" as const }];
const options = { colorBy: "value" as const, thresholds: limits, scale: null, sizes: null };

describe("map markers", () => {
  it("never colours a silent device by its old value", () => {
    const track = makeTrack({ devices: [{ id: "A", value: 95, reporting: false }] });
    const [m] = markersAt(track, 0, options);
    expect(m!.tone).toBe("stale");
    expect(m!.value).toBeNull();
    expect(toneFill(m!.tone, false)).toBe("var(--color-surface)");
  });

  it("colours a reading by its limits", () => {
    const track = makeTrack({ devices: [{ id: "A", value: 20 }, { id: "B", value: 60 }, { id: "C", value: 90 }] });
    expect(markersAt(track, 0, options).map((m) => m.tone)).toEqual(["ok", "warn", "crit"]);
  });

  it("shades along the range when the reading has no limits", () => {
    const track = makeTrack({ devices: [{ id: "A", value: 10 }, { id: "B", value: 30 }] });
    const out = markersAt(track, 0, { ...options, thresholds: [], scale: extent(track.value) });
    expect(out.map((m) => m.shade)).toEqual([0, 1]);
  });

  it("marks hardware that never sends the reading", () => {
    const track = makeTrack({ devices: [{ id: "A", value: null, sendsValue: false }] });
    expect(markersAt(track, 0, options)[0]).toMatchObject({ tone: "none", sendsValue: false });
  });

  it("sizes markers by the second reading", () => {
    const track = makeTrack({ devices: [{ id: "A", value: 1, size: 0 }, { id: "B", value: 1, size: 10 }] });
    const [small, big] = markersAt(track, 0, { ...options, sizes: extent(track.size) });
    expect(big!.radius).toBeGreaterThan(small!.radius);
  });
});

describe("trail", () => {
  it("breaks at a gap and stops at the time shown", () => {
    const track = makeTrack({ times: [1, 2, 3, 4, 5], devices: [{ id: "A", value: 1, reportingAt: [true, true, false, true, true] }] });
    expect(trailRuns(track, Infinity)).toEqual([[0, 1], [3, 4]]);
    expect(trailRuns(track, 4)).toEqual([[0, 1], [3]]);
  });
});
