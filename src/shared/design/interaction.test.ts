/// <reference types="node" />
/**
 * Interaction basics live in global CSS (index.css, base layer), so they are
 * checked at the source: Tailwind's reset leaves buttons on the default arrow,
 * and without these rules a control gives no sign that it is clickable.
 */

import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

// The rules below are matched as multi-line strings. A Windows checkout with
// core.autocrlf turns every line ending into \r\n, which made them fail on a
// stylesheet that was perfectly correct, so the source is normalised first.
const read = (url: URL) => readFileSync(fileURLToPath(url), "utf8").replace(/\r\n/g, "\n");
const css = read(new URL("../../index.css", import.meta.url));
const tokens = read(new URL("./tokens.css", import.meta.url));

/** The body of the first rule whose selector list contains `selector`. */
function ruleFor(selector: string): string {
  const at = css.indexOf(selector);
  expect(at, `no rule mentions ${selector}`).toBeGreaterThanOrEqual(0);
  return css.slice(css.indexOf("{", at) + 1, css.indexOf("}", at));
}

describe("global interaction rules", () => {
  it("every actionable control gets a pointer cursor", () => {
    const rule = ruleFor("button:not(:disabled),");
    expect(rule).toMatch(/cursor:\s*pointer/);
    for (const selector of ["select:not(:disabled)", "summary", "a[href]"]) {
      expect(css).toContain(selector);
    }
  });

  it("a disabled control says so with a not-allowed cursor", () => {
    expect(ruleFor("button:disabled,")).toMatch(/cursor:\s*not-allowed/);
  });

  it("is in the base layer, so a component's own cursor-grab / cursor-se-resize still wins", () => {
    const layerStart = css.indexOf("@layer base");
    expect(layerStart).toBeGreaterThanOrEqual(0);
    expect(css.indexOf("button:not(:disabled),")).toBeGreaterThan(layerStart);
  });

  it("eases colour, background, border, shadow and opacity changes over the shared motion token", () => {
    const rule = ruleFor("textarea,\n  summary {");
    for (const prop of ["color", "background-color", "border-color", "box-shadow", "opacity"]) {
      expect(rule).toContain(prop);
    }
    expect(rule).toContain("var(--motion-fast)");
  });

  it("collapses all motion for people who ask for reduced motion", () => {
    expect(tokens).toMatch(/prefers-reduced-motion: reduce[\s\S]*transition-duration: 0\.01ms/);
  });
});

describe("card edge", () => {
  const rule = () => ruleFor(".card-edge {");

  it("is a blended gradient hairline clipped to the border box, not a flat single-colour ring", () => {
    const r = rule();
    expect(r).toMatch(/linear-gradient\(\s*145deg/);
    expect(r).toContain("border-box");
    // The fill stays on the padding box, so the gradient only shows as the 1px edge.
    expect(r).toMatch(/var\(--card-fill, linear-gradient\(var\(--color-surface\), var\(--color-surface\)\)\) padding-box/);
  });

  it("blends the view's own accent into the neutral line", () => {
    const r = rule();
    expect(r).toContain("var(--color-accent-mark)");
    expect(r).toContain("var(--color-line)");
  });

  it("gets depth from soft layered shadows, and a lifted top highlight in dark mode", () => {
    expect(rule()).toMatch(/box-shadow:[\s\S]*,[\s\S]*;/);
    expect(css).toMatch(/\[data-theme='dark'\] \.card-edge \{[^}]*inset 0 1px 0/);
  });

  it("hover warms the glow without changing the edge's thickness", () => {
    expect(ruleFor(".card-edge:hover {")).toContain("box-shadow");
  });
});

// Regression: a focused field showed two rings — its own grey border plus the
// global outline 2px outside it — and the global 4px radius reshaped the field.
describe("focus ring on form fields", () => {
  /** The body of the rule with exactly this selector text in tokens.css. */
  function tokenRule(selector: string): string {
    const at = tokens.indexOf(selector);
    expect(at, `tokens.css has no rule for ${selector}`).toBeGreaterThanOrEqual(0);
    return tokens.slice(tokens.indexOf("{", at) + 1, tokens.indexOf("}", at));
  }

  it("draws one ring on inputs, selects and textareas: outline pulled over the border, border in the accent colour", () => {
    const rule = tokenRule("input:focus-visible,\nselect:focus-visible,\ntextarea:focus-visible");
    expect(rule).toMatch(/outline:\s*2px solid var\(--color-accent-mark\)/);
    expect(rule).toMatch(/outline-offset:\s*-1px/);
    expect(rule).toMatch(/border-color:\s*var\(--color-accent-mark\)/);
    // Never outline:none — the ring stays visible.
    expect(rule).not.toMatch(/outline:\s*none/);
  });

  it("keeps the offset outline and 4px radius for everything that is not a field, and does not reshape fields", () => {
    const rule = tokenRule(":focus-visible:not(input, select, textarea)");
    expect(rule).toMatch(/outline-offset:\s*2px/);
    expect(rule).toMatch(/border-radius:\s*4px/);
    expect(tokenRule("input:focus-visible,\nselect:focus-visible,\ntextarea:focus-visible")).not.toMatch(/border-radius/);
  });
});

describe("Orbit gauge load sweep", () => {
  it("draws the arc from empty and turns the knob along with it, over the same time", () => {
    expect(css).toMatch(/@keyframes orbit-gauge-sweep \{\s*from \{\s*stroke-dashoffset: 1;/);
    expect(css).toMatch(/@keyframes orbit-gauge-knob \{\s*from \{\s*transform: rotate\(var\(--sweep\)\);/);
    const arc = ruleFor(".orbit-gauge-sweep {");
    const knob = ruleFor(".orbit-gauge-knob {");
    const timing = /900ms var\(--ease-out\) backwards/;
    expect(arc).toMatch(timing);
    expect(knob).toMatch(timing);
    expect(knob).toContain("transform-origin: 500px 440px");
  });

  it("waits while the boot screen covers the app, so the sweep is not spent unseen", () => {
    const rule = ruleFor(".app-shell[inert] .orbit-gauge-sweep,");
    expect(rule).toMatch(/animation-play-state:\s*paused/);
  });
});

// Regression: the window scrolled as well as the app's own area (two scrollbars).
// An absolutely positioned screen-reader live region at the bottom of the content
// had no positioned ancestor, so the area's overflow could not clip it and it
// stretched the document. The behaviour is checked in a real browser by
// e2e/views.spec.ts; this keeps the rule that prevents it from being dropped.
describe("app scroll area", () => {
  const rule = () => ruleFor(".main-column > .main-content {");

  it("is the containing block for absolutely positioned content, so it clips all of it", () => {
    expect(rule()).toMatch(/position:\s*relative/);
  });

  it("is the one place the page scrolls", () => {
    expect(rule()).toMatch(/overflow-y:\s*auto/);
  });
});
