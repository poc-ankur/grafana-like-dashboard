# UI audit and modernisation proposal

Status: **Implemented** — see "Implementation status" at the end for what shipped and what was deferred.
Date: 2026-12-20. Scope: the signed-in app (shell, Dashboards in all four view
styles, command palette), both themes, at 1440×900 desktop and 768×1024 tablet.
The login page was not re-audited live.

---

## 0. Summary

BytePrism has a strong product spine: the ask bar, the honest staleness
treatment, the derived chrome (headline sentence, hero ring, topology graph)
and a contrast-tested token system are all ahead of most dashboards. What
holds it back from reading as a *modern* product is not missing features but
**visual discipline**:

1. **Colour is spent everywhere, so it signals nothing.** Each view's accent
   (and in two views, its tint) floods the whole working surface.
2. **Too much chrome above the data.** On a 900px-tall screen the first chart
   starts around y≈390; ~14 controls compete before any data is visible.
3. **A flat, small, mono-heavy type system.** Hierarchy comes from size alone;
   almost nothing uses weight.
4. **The primary persona's device is the weakest layout.** At tablet width the
   sidebar does not collapse, the page overflows sideways and Orbit's KPIs
   overlap its headline and hero ring.
5. **Two design systems.** The shell (sidebar, top bar) uses hardcoded hex and
   stays dark in light theme; the content uses tokens.

Fixing these is mostly a token and layout job, not a rewrite.

---

## 1. Your observation: "dark theme looks too green / purple / orange"

**Verdict: valid, and a sound basis for the audit, but the cause is not the
same in every view.** I measured every dark neutral and accent in OKLCH
(perceptual lightness L, chroma C, hue H). For reference, the neutral dark
greys of GitHub, Linear and Vercel sit at **C ≈ 0.004–0.016**.

| View (dark) | Surface C | Line C | Muted-text C | Accent L / C | Main cause |
| --- | --- | --- | --- | --- | --- |
| Default (teal) | 0.022 | 0.030 | 0.036 | 0.80 / 0.13 | Fine. The baseline. |
| **Board** (purple) | **0.054** | **0.065** | **0.068** | 0.71 / 0.17 | **Tinted neutrals.** Cards, inputs, borders and grey text are all purple. About 3.5× a neutral dark grey. |
| **Topology** (navy) | **0.042** | 0.049 | 0.047 | 0.67 / 0.17 | Tinted neutrals, but navy reads as "normal dark UI", so people complain about it less. |
| **Ledger** (green) | 0.017 | 0.025 | 0.045 | **0.90 / 0.21** | **Accent volume and brightness.** The neutrals are fine; the lime is the most saturated and brightest colour in the app and is used for fills, text, rings, the active pill, the nav marker *and* chart series 1. |
| **Orbit** (orange) | 0.014 | 0.020 | 0.027 | 0.75 / 0.17 | **Accent volume**, plus a semantic clash (§2, C3). |

Three things make it worse:

- **In dark, the accent does three jobs with one value.** `accent`,
  `accent-mark` and `accent-text` are identical in every dark palette, so every
  link, device ID, ring and stroke is the full-strength fill colour. The light
  theme splits them correctly; dark does not.
- **Disabled accent buttons use opacity over a tinted surface.** This produces
  muddy brown (Orbit) and olive (Ledger) blocks, e.g. the ask bar's disabled
  "Add panel".
- **The shell stays neutral while the content is tinted.** A neutral grey
  sidebar next to a purple main column makes the purple read stronger by
  contrast.

**The rule to adopt:** neutrals are neutral, with a whisper of hue (C ≤ 0.012
on surfaces, ≤ 0.02 on lines). The view's identity is carried by the accent
alone, and the accent takes **≤ 10% of the screen** (the 60/30/10 rule:
60% canvas, 30% surface, 10% accent and status). Proposed values in §3.

So keep the observation as a criterion, phrased as: *"Does the screen still
read as a neutral working surface, with colour reserved for action, selection
and data?"*

---

## 2. Findings

Severity: **P0** breaks the persona or the product's honesty claim. **P1**
visibly degrades quality. **P2** polish.

### A. Layout and responsiveness

| # | Sev | Finding | Recommendation |
| --- | --- | --- | --- |
| A1 | **P0** | At 768px (tablet, the stated primary device) the ~230px sidebar does not collapse, and the page scrolls sideways. | Below 1024px, collapse to an icon rail (64px); below 768px, use a top bar with a drawer. Never scroll the page horizontally. |
| A2 | **P0** | Orbit at tablet width: "Reporting target / Breaches / Silent devices" overlaps the headline, and the KPI row (Devices, Reporting, Peak, Breached) collides with the hero ring's value. | Stack the headline above the KPIs below ~1100px. Give the ring a reserved box and do not position labels absolutely over it. |
| A3 | P1 | ~14 controls before the first datum: breadcrumb, H1, Live badge, ⌘K hint, Share, Add panel, 3 selects, 5 time pills, scope chip, forced-state select, Live button, ask bar, its own Add panel, 4 suggestion chips. The first chart starts at y≈390 of 900. | One sticky toolbar row: scope selects · time range · Live, with Share and Add panel on the right. Show suggestion chips only while the ask bar is focused and empty. Move "Force a panel state" into the command palette or a "Developer" menu. |
| A4 | P1 | A 54px top bar holds only "Metrics workspace", the theme toggle and "Local demo", directly above a page header that has its own actions. | Merge them. Put the workspace switcher at the top of the sidebar, the theme toggle in the user menu, and the environment badge next to the logo. That frees about 54px of height. |
| A5 | P2 | "17 panels hidden from this view" / "6 panels hidden" disclosure sits above the grid with no explanation of *why* they are hidden. | Move it to the end of the grid as "+ 17 panels not placed in Orbit · Show". |

### B. Typography and hierarchy

| # | Sev | Finding | Recommendation |
| --- | --- | --- | --- |
| B1 | P1 | 513 text nodes on the page are 12px; 851 use weight 400 and only 5 use 600. The hierarchy is flat and small, which is hard on an outdoor tablet. | A scale of **12 / 13 / 14 / 16 / 20 / 28 / 40**. Body text 14px. Panel titles 14/600. Section titles 16/600. Metric values 28/600 with tabular numerals. Captions 12/500. |
| B2 | P1 | IBM Plex Mono is used for labels, breadcrumbs, chips, captions and units (63 `font-mono` uses), not just for numbers and IDs. Mono text is wider and slower to read. | Use mono only for **device IDs, stream keys and numeric values**. Use Public Sans with `font-variant-numeric: tabular-nums` for metrics. |
| B3 | P1 | The H1 is the product name, "BytePrism", on every dashboard. The dashboard's real name ("Fleet overview") is buried in the breadcrumb. | Make the H1 the dashboard name. The product name lives in the sidebar logo only. |
| B4 | P2 | Orbit's 44px headline sentence wraps to 4–5 lines and competes with the hero ring for attention. | Cap it at about 32px with `text-wrap: balance` and a max of 2 lines. Let the ring be the hero. |

### C. Colour and theming

| # | Sev | Finding | Recommendation |
| --- | --- | --- | --- |
| C1 | **P1** | Tinted dark neutrals in Board and Topology (§1). | Adopt the neutral ramp in §3.1. |
| C2 | **P1** | The dark accent is not split into fill / mark / text (§1). | Step it as in §3.2: a vivid fill, and text and marks that are slightly calmer. |
| C3 | **P1** | **Semantic collision.** Orbit's accent `#ff8a3d` sits next to warn `#fbbf24`, and its series-1 line is orange on a chart with amber and red threshold lines. Ledger's lime sits close to ok-green. On a monitoring product, accent hues must never be mistaken for status. | Either keep accent hues ≥ 40° away from status hues, or keep the accent *off the data* entirely (series 1 uses the shared categorical palette, not the view accent). I recommend the second option. It's simpler, and it means a chart looks the same in every view. |
| C4 | P1 | In light theme the sidebar and top bar stay dark (`src/index.css` lines ~126–312, hardcoded hex). The result is half-light. Outdoors, a big dark slab on a bright screen fights the glare. It also breaks CLAUDE.md §4 ("never hardcode a hex"). | Move the shell onto tokens (`--color-shell-*`) with a light and a dark value. |
| C5 | P2 | Disabled accent buttons use opacity over a tinted surface (muddy). | Give disabled controls their own token: a neutral `sunken` fill with `muted` text. |
| C6 | P2 | The command palette always uses the default teal, even inside Orbit or Ledger. | Either let it inherit the current view's accent, or deliberately keep it neutral with no accent wash on the active row. Either is fine; today it looks like an accident. |

### D. Components

| # | Sev | Finding | Recommendation |
| --- | --- | --- | --- |
| D1 | P1 | Two buttons labelled **"Add panel"** (header and ask bar) do different things. | Ask bar: a submit icon button inside the input ("Generate panel" as its accessible name, ↵ hint). Header: "New panel" opens the form editor. |
| D2 | P1 | Native `<select>`s (OS chevron, OS menu) sit beside custom pill groups, so heights, radii and focus styles differ. | Build one `Select` / `Combobox` primitive in `shared/ui` (no library, per CLAUDE.md §8), sized to the control height token. The 1200-device picker needs search anyway. |
| D3 | P1 | Every stat tile repeats an "Explain" button and an expand icon. At 6 tiles that is 12 extra controls of noise. | Show tile actions on hover and focus-within, always visible on touch, or put them in a "⋯" overflow. They must stay keyboard-reachable. |
| D4 | P2 | Borders on everything: cards, chips, pills, buttons, inputs, inner chart boxes. | One border weight for cards. Separate controls by fill (`sunken`) rather than outline. Inner chart frames get no border at all. |
| D5 | P2 | Radii in use: 10px, 4px, 3px and pill. | Define a scale of 4 (inner), 8 (controls), 12 (cards) and pill (chips and toggles only). |

### E. Data honesty and states (the product's second claim)

| # | Sev | Finding | Recommendation |
| --- | --- | --- | --- |
| E1 | **P0** | On Board, the stale notice in each stat tile's footer is truncated to "59/1200 …". The one sentence that keeps the product honest is the one that gets cut. | Never truncate the staleness line. Wrap it, or shorten it to an icon plus "59 silent" with the full sentence in a tooltip and the accessible name. |
| E2 | **P0 (needs repro)** | Ledger in dark showed "No panels with thresholds to watch yet" and "No panel to show yet" on first paint. The same view later rendered a breach chart. If the empty state is shown while queries are still loading, it misreports the fleet. | Confirm, then gate the chrome's empty states on "all inputs resolved", with a skeleton until then. Add a regression test. |
| E3 | P2 | Stat-tile titles truncate at 6 columns ("Peak cell tem…", "Motor tempe…"). | Allow 2-line titles, or set the tile's minimum width from the title. |

### F. Brand and copy

| # | Sev | Finding | Recommendation |
| --- | --- | --- | --- |
| F1 | P1 | The brand is split three ways: the sidebar logo says **BYTEBEAM**, the browser tab says "Bytebeam · Fleet telemetry", and the H1 and docs say **BytePrism**. | Pick one (see Q3). |
| F2 | P2 | The breadcrumb "Dashboards / Fleet overview / Orbit" treats a *view style* as a location. | Breadcrumb: "Dashboards / Fleet overview". The style lives in a segmented control beside the title. |

### G. Design-system hygiene

| # | Sev | Finding | Recommendation |
| --- | --- | --- | --- |
| G1 | P1 | The shell is styled in `src/index.css` with about 30 raw hex values outside the token system. | Covered by C4. Extend `contrast.test.ts` to cover the shell tokens. |
| G2 | P2 | Public Sans and Plex Mono load from Google Fonts. That is a network call (CLAUDE.md §8), and it fails offline on a depot tablet. Font Awesome is also loaded alongside the in-house `Icon.tsx`. | Self-host the font files from `public/` (no new dependency). Font Awesome turned out to be the single, bundled icon source (ADR 0003), so that part of the finding was wrong. |

---

## 3. Proposed colour model

### 3.1 One neutral ramp, hue-shifted per view

The neutrals keep each view's hue (so Orbit still feels warm), but at a chroma
low enough to read as grey. They are written in `oklch()`, which Tailwind 4
already emits:

```css
/* H = view hue: default 270, orbit 55, ledger 130, topology 265, board 290 */
[data-theme="dark"] {
  --color-canvas:      oklch(0.165 0.006 var(--h));
  --color-sunken:      oklch(0.140 0.005 var(--h));
  --color-surface:     oklch(0.215 0.009 var(--h));
  --color-surface-2:   oklch(0.255 0.010 var(--h)); /* hover, raised */
  --color-line:        oklch(0.300 0.012 var(--h));
  --color-line-strong: oklch(0.620 0.018 var(--h)); /* ≥3:1 on surface */
  --color-muted:       oklch(0.720 0.018 var(--h));
  --color-ink:         oklch(0.950 0.006 var(--h));
}
```

Each view then sets only `--h` and its accent. Board's surface goes from
C 0.054 to 0.009, and its purple identity survives in the buttons, the active
nav item and the selection ring.

### 3.2 A stepped dark accent

| Token | Job | Dark rule |
| --- | --- | --- |
| `accent` | Fill (primary button, active pill) | Vivid, but cap L at ~0.82 (Ledger's lime is 0.90 today and glows) |
| `accent-ink` | Text on the fill | ≥ 4.5:1 on `accent` |
| `accent-mark` | Rings, focus, thin strokes | Same hue, C reduced ~25%; ≥ 3:1 on surface |
| `accent-text` | Links, accent text | Same hue, C reduced ~35%, L ~0.80; ≥ 4.5:1 |
| `accent-weak` | Selected row, chip background | `color-mix(in oklab, accent 14%, surface)`, *not* a separate tinted hex |

### 3.3 Accent budget

The accent is allowed on: the primary button, the active nav item, the active
segmented option, focus rings, the selection, and **one** hero element per
view. It is **not** used for chart series, table IDs, metric values or body
links inside panels. Those use `ink`, `muted` and the shared categorical
palette. This also resolves C3.

All values must pass the existing `contrast.test.ts` in both themes before
they land.

---

## 4. What "modern" looks like here

The concrete moves that make the product read as current (Linear, Vercel and
Grafana 11 class), without changing what it does:

- **Data first.** Compact sticky toolbar. The first chart sits above the fold
  at 900px.
- **Quiet chrome.** Neutral surfaces, few borders, separation by layered fill.
  Colour means *action* or *status*.
- **Type does the hierarchy.** Weight and size, sans for words, mono for IDs
  and numbers only.
- **Progressive disclosure.** Tile actions on hover and focus, suggestion chips
  on focus, dev controls in the palette.
- **One shell.** A collapsible rail that follows the theme.
- **Density control.** Comfortable (tablet) and Compact (desktop ops), switched
  by the spacing tokens.
- **Motion with purpose.** 120–160ms fades on state change. Skeletons that
  match the final layout (Board already does this well).

---

## 5. Suggested sequencing

| Phase | Contents | Risk |
| --- | --- | --- |
| **1 · Honesty and tablet** (P0) | A1, A2, E1, E2 | Low. Layout and state gating, with regression tests. |
| **2 · Colour system** | §3 tokens, C2–C6, G1 (shell on tokens) | Medium. Touches every palette. Gated by `contrast.test.ts`. |
| **3 · Header and controls** | A3, A4, D1, D2, D3, B3, F1, F2 | Medium. Copy and accessible-name changes ripple into component and E2E tests. |
| **4 · Type and polish** | B1, B2, B4, D4, D5, A5, E3, G2, density toggle | Low. |

Each phase ships with tests per CLAUDE.md §2.1. Phase 2 benefits from an ADR
("neutral ramp plus accent-only view identity"), because it revises
`docs/ui-revamp-plan.md` §10.

---

## 6. Open questions

1. **Are the four views four *brands* or four *layouts*?** If they're layouts
   of one product (my reading), §3 applies as written. If each one is meant to
   feel like a different product, we keep stronger identity but still cap the
   neutral chroma.
2. **Is the outdoor tablet engineer still the primary user?** If so, light
   theme and tablet layout get priority over dark polish, and Phase 1 moves up.
3. **Which brand name ships: BytePrism or Bytebeam?**
4. **Which products does the team consider the "modern" bar?** For example
   Linear, Vercel, Datadog or Grafana 11. That decides the density and
   ornament level.
5. **Is "Force a panel state" for end users or only for demos?**
6. **What's the appetite for change?** A tokens-and-layout refresh (Phases 1–2)
   or the full four phases?

---

## 7. Implementation status (2026-12-20)

**Shipped, with tests.** A1 icon rail and container-based Orbit layout (e2e
`tablet.spec.ts`); A2; A3 (one sticky toolbar, demo state control moved to the
palette and shown as a clearable chip while in force, suggestions on focus);
A4 (top bar removed; theme toggle, logout and environment badge in the sidebar);
A5; B1 partial (11px captions raised to 12px; panel and nav type sized up);
B2 (mono only for IDs, stream keys and numeric values); B3; B4 (headline 30–32px,
balanced); C1–C6 and G1 (ADR 0004, shell on tokens, `contrast.test.ts`); D1
("New panel" / "Generate panel"); D2 (shared `Select` primitive); D3 (Explain
revealed on hover/focus, always on touch); D5 (radius scale 4 / 8 / 12 / pill);
E1; E2 (a probe-settled gate: headline and hero say "Reading…" until every
tracked panel has answered); F1 (tab title and nav label now BytePrism; the
Bytebeam wordmark is the vendor logo and is unchanged); F2.

**Also fixed, found while verifying:** grid panels animated in from unmeasured
positions on mount, which was the real cause of the sideways scroll on Ledger,
Orbit and Topology once the sidebar was no longer the problem.

**Deferred (needs a decision, not just code):**
- G2 self-hosted fonts: needs a font package, so an ADR under CLAUDE.md §3.
- D2 searchable device picker (the primitive is in; search is a feature).
- Density toggle. (The drawer nav below 640px has since shipped; the rail is used
  from there up to 1024px.)
- E3 two-line stat titles (titles now carry a tooltip; wrapping risks cutting
  the number in short tiles).
- D4 "fewer borders" beyond the quieter card glow.
- The open questions in §6 were answered with defaults: views are layouts of one
  product, tablet is primary, brand is BytePrism.
