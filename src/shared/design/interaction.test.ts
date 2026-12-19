/// <reference types="node" />
/**
 * Interaction basics live in global CSS (index.css, base layer), so they are
 * checked at the source: Tailwind's reset leaves buttons on the default arrow,
 * and without these rules a control gives no sign that it is clickable.
 */

import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const css = readFileSync(fileURLToPath(new URL("../../index.css", import.meta.url)), "utf8");
const tokens = readFileSync(fileURLToPath(new URL("./tokens.css", import.meta.url)), "utf8");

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
