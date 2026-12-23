import { describe, expect, it } from "vitest";
import { clampView, fitView, INDIA_BOUNDS, panBy, toScreen, toWorld, zoomAt } from "./project";

const size = { width: 400, height: 300 };
const delhi = { lat: 28.61, lon: 77.21 };
const chennai = { lat: 13.08, lon: 80.27 };

describe("map projection", () => {
  it("puts north above south and east right of west", () => {
    expect(toWorld(delhi).y).toBeLessThan(toWorld(chennai).y);
    expect(toWorld(delhi).x).toBeLessThan(toWorld(chennai).x);
  });

  it("fits every point inside the box", () => {
    const view = fitView([delhi, chennai], size);
    for (const p of [delhi, chennai]) {
      const s = toScreen(toWorld(p), view, size);
      expect(s.x).toBeGreaterThanOrEqual(0);
      expect(s.x).toBeLessThanOrEqual(size.width);
      expect(s.y).toBeGreaterThanOrEqual(0);
      expect(s.y).toBeLessThanOrEqual(size.height);
    }
  });

  it("shows all of India when there are no points", () => {
    const view = fitView([], size);
    const north = toScreen(toWorld({ lat: INDIA_BOUNDS.maxLat, lon: 77 }), view, size);
    const south = toScreen(toWorld({ lat: INDIA_BOUNDS.minLat, lon: 77 }), view, size);
    expect(north.y).toBeGreaterThanOrEqual(-0.001);
    expect(south.y).toBeLessThanOrEqual(size.height + 0.001);
  });

  it("does not zoom out past India", () => {
    const whole = fitView([], size);
    expect(zoomAt(whole, size, 0.1).scale).toBeCloseTo(whole.scale);
  });

  it("does not pan outside India", () => {
    const zoomed = zoomAt(fitView([], size), size, 4);
    const far = panBy(zoomed, size, 100_000, 0);
    const west = toScreen(toWorld({ lat: 22, lon: INDIA_BOUNDS.minLon }), far, size);
    expect(west.x).toBeCloseTo(0);
  });

  it("keeps the point under the cursor still while zooming", () => {
    const view = fitView([delhi, chennai], size);
    const at = toScreen(toWorld(delhi), view, size);
    const next = zoomAt(view, size, 2, at.x, at.y);
    const after = toScreen(toWorld(delhi), next, size);
    expect(after.x).toBeCloseTo(at.x);
    expect(after.y).toBeCloseTo(at.y);
  });

  it("does not move a view that is already inside", () => {
    const view = zoomAt(fitView([], size), size, 4);
    expect(clampView(view, size)).toEqual(view);
  });
});

// Regression: the zoom limit was so low that a whole city fleet fitted into one
// cluster circle.
describe("a city-sized fleet", () => {
  it("is fitted wide enough to tell its devices apart", () => {
    const west = { lat: 28.47, lon: 77.07 };
    const east = { lat: 28.75, lon: 77.35 };
    const view = fitView([west, east], size);
    const a = toScreen(toWorld(west), view, size);
    const b = toScreen(toWorld(east), view, size);
    expect(a.y - b.y).toBeGreaterThan(size.height / 2);
  });
});
