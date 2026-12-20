import { describe, expect, it } from "vitest";
import { SHOWCASE_SLIDES, stepSlide } from "./showcase";

describe("stepSlide", () => {
  it("steps forward and wraps past the last slide", () => {
    expect(stepSlide(0, 1, 4)).toBe(1);
    expect(stepSlide(3, 1, 4)).toBe(0);
  });

  it("steps back and wraps before the first slide", () => {
    expect(stepSlide(0, -1, 4)).toBe(3);
    expect(stepSlide(2, -1, 4)).toBe(1);
  });

  it("handles jumps larger than the deck and an empty deck", () => {
    expect(stepSlide(1, 9, 4)).toBe(2);
    expect(stepSlide(0, 1, 0)).toBe(0);
  });
});

describe("SHOWCASE_SLIDES", () => {
  it("shows each of the four Dashboards views exactly once", () => {
    expect(SHOWCASE_SLIDES.map((s) => s.view).sort()).toEqual(["board", "ledger", "orbit", "topology"]);
  });

  it("gives every slide a title, a body and real alt text", () => {
    for (const slide of SHOWCASE_SLIDES) {
      expect(slide.title.length).toBeGreaterThan(0);
      expect(slide.body.length).toBeGreaterThan(0);
      expect(slide.alt).toMatch(new RegExp(`^The ${slide.name} view: `));
    }
  });
});
