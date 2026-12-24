/**
 * The automated contrast check docs/ui-revamp-plan.md's P9 calls for: every
 * text and UI-component colour pair the app actually draws, checked in both
 * themes. Each Dashboards view (Orbit, Ledger, Topology, Board) carries its
 * own full palette (viewPalettes.css) — canvas tint, neutrals and a split
 * accent (fill / mark / text) — layered over the shared status and series
 * colours. So every pair that involves a surface is checked per view per
 * theme, not once: the same crit red has to clear 4.5:1 on Ledger's green-grey
 * canvas AND on Board's lavender one.
 */

/// <reference types="node" />
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { contrastRatio, oklchChroma, parseTokenBlock } from "./contrast";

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
  ["color-ok-ink", "color-ok-weak", 4.5, "an ok chip"],
  ["color-warn-ink", "color-warn-weak", 4.5, "a warn chip"],
  ["color-crit-ink", "color-crit-weak", 4.5, "a crit chip"],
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
  ["color-ok-ink", "color-surface", 4.5, "an all-clear number or label (e.g. Breaches: 0)"],
  ["color-ok-ink", "color-sunken", 4.5, "an all-clear label on a sunken card"],
  ["color-warn-ink", "color-canvas", 4.5, "a warn-level label straight on the canvas"],
  ["color-crit-ink", "color-canvas", 4.5, "a crit-level label straight on the canvas"],
  ["color-accent-text", "color-surface", 4.5, "a link or accent-coloured label on a panel"],
  ["color-accent-text", "color-canvas", 4.5, "a link or accent-coloured label on the canvas"],
  ["color-accent-text", "color-sunken", 4.5, "a link on a sunken card"],
  ["color-accent-text", "color-accent-weak", 4.5, "accent text on a highlighted chip"],
];

// Marks and UI-component borders only need the non-text floor.
const UI_PAIRS: [string, string, number, string][] = [
  ["color-ok", "color-surface", 3, "the ok-level gauge arc / topology ring"],
  ["color-warn", "color-surface", 3, "a warn threshold line"],
  ["color-crit", "color-surface", 3, "a crit threshold line"],
  ["color-line-strong", "color-surface", 3, "a control's own border"],
  ["color-series-1", "color-surface", 3, "chart series 1"],
  ["color-series-2", "color-surface", 3, "chart series 2"],
  ["color-series-3", "color-surface", 3, "chart series 3"],
  ["color-series-4", "color-surface", 3, "chart series 4"],
  ["color-accent-mark", "color-surface", 3, "a focus ring, selected border, accent stroke or pulse dot"],
  ["color-accent-mark", "color-canvas", 3, "a focus ring drawn straight on the canvas"],
  ["color-line-strong", "color-canvas", 3, "a control's border on the canvas"],
];

// Re-checked per view below, since viewPalettes.css overrides these three.
const ACCENT_TEXT_PAIRS: [string, string, number, string][] = [
  ["color-accent-ink", "color-accent", 4.5, "text on the accent-filled control"],
];
const ACCENT_UI_PAIRS: [string, string, number, string][] = [
  // The accent FILL is deliberately not held to 3:1 against a surface (lime on white is
  // ~1.7:1): it is never a bare mark — its label (accent-ink, 4.5:1 above) identifies the
  // control, and thin marks use accent-mark instead (checked for every view in UI_PAIRS).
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
      it.each(TEXT_PAIRS)("%s on %s clears 4.5:1 (%s)", (fg, bg, min) => {
        expect(contrastRatio(tokens[fg]!, tokens[bg]!)).toBeGreaterThanOrEqual(min);
      });
      it.each(UI_PAIRS)("%s on %s clears 3:1 (%s)", (fg, bg, min) => {
        expect(contrastRatio(tokens[fg]!, tokens[bg]!)).toBeGreaterThanOrEqual(min);
      });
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

// Shell tokens are global (the shell never carries a view palette), so they are
// checked once per theme, plus against each view's accent for the nav marker.
const SHELL_TEXT_PAIRS: [string, string, number, string][] = [
  ["color-shell-ink", "color-shell-bg", 4.5, "nav text on the sidebar"],
  ["color-shell-ink", "color-shell-active", 4.5, "the selected nav item's text"],
  ["color-shell-ink", "color-shell-hover", 4.5, "a hovered nav item's text"],
  ["color-shell-muted", "color-shell-bg", 4.5, "muted shell text (user, captions)"],
  ["color-shell-muted", "color-shell-hover", 4.5, "muted shell text on hover"],
];

describe("app shell tokens", () => {
  for (const [themeName, tokens] of Object.entries(THEMES)) {
    it.each(SHELL_TEXT_PAIRS)(`${themeName}: %s on %s clears 4.5:1 (%s)`, (fg, bg, min) => {
      expect(contrastRatio(tokens[fg]!, tokens[bg]!)).toBeGreaterThanOrEqual(min);
    });
  }

  // The selected nav item draws its own view's accent-mark/-text on shell-active.
  for (const [label, tokens] of Object.entries(VIEW_THEMES)) {
    const shell = label.includes("(dark)") ? dark : light;
    it(`${label}: the nav marker (accent-mark) clears 3:1 on shell-active`, () => {
      expect(contrastRatio(tokens["color-accent-mark"]!, shell["color-shell-active"]!)).toBeGreaterThanOrEqual(3);
    });
    it(`${label}: the nav icon (accent-text) clears 4.5:1 on shell-active`, () => {
      expect(contrastRatio(tokens["color-accent-text"]!, shell["color-shell-active"]!)).toBeGreaterThanOrEqual(4.5);
    });
  }
});

// The audit's "too green / purple / orange" finding, as a regression test: dark
// neutrals may carry a hue, but only a whisper of it. A reference neutral dark
// grey (GitHub, Linear, Vercel) is C 0.004–0.016; the old Board palette's
// surface was 0.054.
describe("dark neutrals stay neutral", () => {
  const SURFACE_MAX = 0.013;
  const LINE_MAX = 0.02;
  const MUTED_MAX = 0.03;
  const dark_tokens: Record<string, Record<string, string>> = { default: dark };
  for (const view of VIEWS) dark_tokens[view] = VIEW_THEMES[`${view} (dark)`]!;

  for (const [name, t] of Object.entries(dark_tokens)) {
    it(`${name}: canvas, surface, sunken and grid chroma <= ${SURFACE_MAX}`, () => {
      for (const k of ["color-canvas", "color-surface", "color-sunken", "color-grid"]) {
        expect(oklchChroma(t[k]!), k).toBeLessThanOrEqual(SURFACE_MAX);
      }
    });
    it(`${name}: line and line-strong chroma <= ${LINE_MAX}`, () => {
      for (const k of ["color-line", "color-line-strong"]) expect(oklchChroma(t[k]!), k).toBeLessThanOrEqual(LINE_MAX);
    });
    it(`${name}: muted text chroma <= ${MUTED_MAX}`, () => {
      expect(oklchChroma(t["color-muted"]!)).toBeLessThanOrEqual(MUTED_MAX);
    });
  }

  it("the dark accent is stepped: fill is more saturated than mark, mark more than text", () => {
    for (const [name, t] of Object.entries(dark_tokens)) {
      expect(oklchChroma(t["color-accent"]!), name).toBeGreaterThan(oklchChroma(t["color-accent-mark"]!));
      expect(oklchChroma(t["color-accent-mark"]!), name).toBeGreaterThan(oklchChroma(t["color-accent-text"]!));
    }
  });

  it("every view declares all four series colours in both themes (ADR 0007)", () => {
    for (const view of VIEWS) {
      for (const block of [VIEW_LIGHT[view]!, VIEW_DARK[view]!]) {
        for (const n of [1, 2, 3, 4]) expect(block, view).toContain(`--color-series-${n}:`);
      }
    }
  });

  it("treemap labels stay readable on the ramp steps they sit on", () => {
    const mix = (a: string, b: string, t: number) =>
      "#" + [1, 3, 5].map((i) => Math.round(parseInt(a.slice(i, i + 2), 16) * t + parseInt(b.slice(i, i + 2), 16) * (1 - t)).toString(16).padStart(2, "0")).join("");
    for (const [name, t] of Object.entries(VIEW_THEMES)) {
      for (const share of [0.18, 0.34, 0.44]) {
        expect(contrastRatio(t["color-ink"]!, mix(t["color-series-1"]!, t["color-surface"]!, share)), `${name} ${share}`).toBeGreaterThanOrEqual(4.5);
      }
    }
  });
});

// The sign-in page (no view palette): its brand column sits on shell-panel, and
// its demo strip on accent-weak. Regression for the login audit (L1): the old
// brand panel put white text on the accent fill at 1.8–2.2:1.
describe("sign-in page tokens", () => {
  const PAIRS: [string, string, number, string][] = [
    ["color-shell-ink", "color-shell-panel", 4.5, "brand column text"],
    ["color-shell-muted", "color-shell-panel", 4.5, "brand column secondary text"],
    ["color-accent-mark", "color-shell-panel", 3, "brand column check marks"],
    ["color-ink", "color-accent-weak", 4.5, "demo notice text"],
    ["color-crit-ink", "color-canvas", 4.5, "a field error under an input"],
    ["color-stale", "color-surface", 4.5, "the sample's stale label"],
  ];
  for (const [themeName, tokens] of Object.entries(THEMES)) {
    it.each(PAIRS)(`${themeName}: %s on %s clears %s:1 (%s)`, (fg, bg, min) => {
      expect(contrastRatio(tokens[fg]!, tokens[bg]!)).toBeGreaterThanOrEqual(min);
    });
  }
});
