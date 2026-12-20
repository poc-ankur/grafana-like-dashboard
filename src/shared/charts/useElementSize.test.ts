/** unitsHigh — the drawing height that keeps a 100-unit-wide chart undistorted. */

import { describe, expect, it } from "vitest";
import { unitsHigh } from "./useElementSize";

describe("unitsHigh", () => {
  it("matches the measured aspect ratio, so a circle drawn in it stays round", () => {
    expect(unitsHigh(800, 400)).toBe(50);
    expect(unitsHigh(400, 400)).toBe(100);
    expect(unitsHigh(1000, 500)).toBe(50);
  });

  it("falls back to the default shape until the box has been measured", () => {
    expect(unitsHigh(0, 0)).toBe(64);
    expect(unitsHigh(0, 300, 40)).toBe(40);
  });

  it("clamps an extreme box so nothing is drawn absurdly flat or tall", () => {
    expect(unitsHigh(2000, 100)).toBe(20);
    expect(unitsHigh(100, 2000)).toBe(160);
  });
});

import { stripThickness } from "./useElementSize";

describe("stripThickness", () => {
  it("keeps the compact default (undefined) for a narrow or unmeasured box", () => {
    expect(stripThickness(300, 600, 64, 240)).toBeUndefined();
    expect(stripThickness(800, 0, 64, 240)).toBeUndefined();
  });

  it("grows with the available height, within its limits", () => {
    expect(stripThickness(800, 600, 64, 240)).toBe(240); // 40% of 600 = 240
    expect(stripThickness(800, 400, 64, 240)).toBe(160);
    expect(stripThickness(800, 100, 64, 240)).toBe(64); // floor
    expect(stripThickness(800, 2000, 64, 240)).toBe(240); // ceiling
  });
});
