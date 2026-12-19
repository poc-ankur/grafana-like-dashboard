/**
 * The automated contrast check docs/ui-revamp-plan.md's P9 calls for,
 * "scoped to the Dashboards page": every text and UI-component colour pair
 * the app actually draws, checked in both themes. Orbit, Ledger, Topology
 * and Board each override `--color-accent(-ink|-weak)` and
 * `--color-series-1` with their own identity (viewPalettes.css) — every
 * other token (status colours, the rest of the categorical series, ink,
 * surfaces) stays the one shared set, so those pairs are checked once; the
 * accent-dependent pairs are re-checked per view, since that's exactly what
 * now differs.
 */

/// <reference types="node" />
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { contrastRatio, parseTokenBlock } from "./contrast";

const css = readFileSync(fileURLToPath(new URL("./tokens.css", import.meta.url)), "utf-8");
const paletteCss = readFileSync(
  fileURLToPath(new URL("../../features/dashboards/views/viewPalettes.css", import.meta.url)),
  "utf-8",
);

// The light block is the first `{...}` (the `@theme` rule); the dark block is
// `[data-theme="dark"] { ... }`, which only overrides what differs from light.
const lightBlock = css.slice(css.indexOf("@theme"), css.indexOf("[data-theme"));
const darkBlock = css.slice(css.indexOf('[data-theme="dark"]'), css.indexOf("html {"));

const light = parseTokenBlock(lightBlock);
const dark = { ...light, ...parseTokenBlock(darkBlock) };

const THEMES = { light, dark };

/** Pulls out { orbit: "...declarations...", ledger: "...", ... } for a given
 *  selector prefix, light or dark-nested. */
function paletteBlocksFor(pattern: RegExp): Record<string, string> {
  const out: Record<string, string> = {};
  let m: RegExpExecArray | null;
  while ((m = pattern.exec(paletteCss))) {
    // The light pattern also matches inside `[data-theme="dark"] [data-dash-view="x"] { ... }`,
    // since that selector's tail is textually identical to the light one's —
    // first match wins, which is always the true light block (it appears
    // earlier in the file, before that view's dark override).
    if (!(m[1]! in out)) out[m[1]!] = m[2]!;
  }
  return out;
}

const VIEW_LIGHT = paletteBlocksFor(/\[data-dash-view="(\w+)"\]\s*\{([^}]*)\}/g);
const VIEW_DARK = paletteBlocksFor(/\[data-theme="dark"\]\s*\[data-dash-view="(\w+)"\]\s*\{([^}]*)\}/g);
const VIEWS = Object.keys(VIEW_LIGHT);

// Every view, in both themes, with its own palette layered over the shared base.
const VIEW_THEMES: Record<string, Record<string, string>> = {};
for (const view of VIEWS) {
  VIEW_THEMES[`${view} (light)`] = { ...light, ...parseTokenBlock(VIEW_LIGHT[view]!) };
  VIEW_THEMES[`${view} (dark)`] = { ...dark, ...parseTokenBlock(VIEW_DARK[view]!) };
}

// [foreground, background, minimum ratio, what it is]
const TEXT_PAIRS: [string, string, number, string][] = [
  ["color-ink", "color-canvas", 4.5, "body text on canvas"],
  ["color-ink", "color-surface", 4.5, "body text on a panel"],
  ["color-ink", "color-sunken", 4.5, "body text on a sunken card (chrome's root-cause/details cards)"],
  ["color-muted", "color-canvas", 4.5, "muted text on canvas"],
  ["color-muted", "color-surface", 4.5, "muted text on a panel"],
  ["color-muted", "color-sunken", 4.5, "muted text on a sunken card"],
  ["color-warn-ink", "color-surface", 4.5, "a warn-level number on a panel"],
  ["color-warn-ink", "color-sunken", 4.5, "a warn breach pill's text (Ledger's hero chart)"],
  ["color-crit-ink", "color-surface", 4.5, "a crit-level number on a panel"],
  ["color-crit-ink", "color-sunken", 4.5, "a crit breach pill's text (Ledger's hero chart)"],
  ["color-stale", "color-surface", 4.5, 'a "(stale)" series label'],
];

// Marks and UI-component borders only need the non-text floor.
const UI_PAIRS: [string, string, number, string][] = [
  ["color-ok", "color-surface", 3, "the ok-level gauge arc / topology ring"],
  ["color-warn", "color-surface", 3, "a warn threshold line"],
  ["color-crit", "color-surface", 3, "a crit threshold line"],
  ["color-line-strong", "color-surface", 3, "a control's own border"],
  ["color-series-2", "color-surface", 3, "chart series 2"],
  ["color-series-3", "color-surface", 3, "chart series 3"],
  ["color-series-4", "color-surface", 3, "chart series 4"],
];

// Re-checked per view below, since viewPalettes.css overrides these three.
const ACCENT_TEXT_PAIRS: [string, string, number, string][] = [
  ["color-accent-ink", "color-accent", 4.5, "text on the accent-filled control"],
];
const ACCENT_UI_PAIRS: [string, string, number, string][] = [
  ["color-accent", "color-surface", 3, "the selected-node ring (Topology) / active nav item"],
  ["color-series-1", "color-surface", 3, "chart series 1 — the view's own dominant colour"],
];
const ACCENT_WEAK_TEXT_PAIRS: [string, string, number, string][] = [
  ["color-ink", "color-accent-weak", 4.5, "body text on a highlighted/selected chip"],
];

describe("design token contrast", () => {
  for (const [themeName, tokens] of Object.entries(THEMES)) {
    describe(`${themeName} theme`, () => {
      it.each(TEXT_PAIRS)("%s on %s clears 4.5:1 (%s)", (fg, bg, min) => {
        expect(contrastRatio(tokens[fg]!, tokens[bg]!)).toBeGreaterThanOrEqual(min);
      });

      it.each(UI_PAIRS)("%s on %s clears 3:1 (%s)", (fg, bg, min) => {
        expect(contrastRatio(tokens[fg]!, tokens[bg]!)).toBeGreaterThanOrEqual(min);
      });
    });
  }

  it("found all four Dashboards view palettes to check", () => {
    expect(VIEWS.sort()).toEqual(["board", "ledger", "orbit", "topology"]);
  });

  for (const [label, tokens] of Object.entries(VIEW_THEMES)) {
    describe(`${label} view palette`, () => {
      it.each(ACCENT_TEXT_PAIRS)("%s on %s clears 4.5:1 (%s)", (fg, bg, min) => {
        expect(contrastRatio(tokens[fg]!, tokens[bg]!)).toBeGreaterThanOrEqual(min);
      });
      it.each(ACCENT_UI_PAIRS)("%s on %s clears 3:1 (%s)", (fg, bg, min) => {
        expect(contrastRatio(tokens[fg]!, tokens[bg]!)).toBeGreaterThanOrEqual(min);
      });
      it.each(ACCENT_WEAK_TEXT_PAIRS)("%s on %s clears 4.5:1 (%s)", (fg, bg, min) => {
        expect(contrastRatio(tokens[fg]!, tokens[bg]!)).toBeGreaterThanOrEqual(min);
      });
    });
  }
});
