# ADR 0004: Neutral surfaces, accent-only identity per Dashboards view

- **Status:** accepted; points 2 and 3 revised by ADR 0007
- **Date:** 2026-12-20
- **Deciders:** project team (from the UI audit, `docs/ui-audit-proposal.md`)
- **Revises:** `docs/ui-revamp-plan.md` §10 (a full palette per view)

## Context

§10 gave each Dashboards view a full palette: canvas tint, neutrals and a vivid
accent. In dark theme that meant Board's surfaces, borders and grey text were
all purple (OKLCH chroma 0.054 on the card, against 0.004–0.016 for the neutral
dark greys of mainstream tools), Ledger's accent was the brightest, most
saturated colour in the app, and Orbit's orange chart line sat beside the amber
warn threshold. A screen that is green, purple or orange all over reads as one
colour, so colour stopped meaning anything — and on a monitoring product the
hue that must mean something is status.

## Decision

1. **Dark neutrals stay neutral.** Each view keeps its hue, but surfaces carry
   chroma <= 0.013, borders <= 0.02, muted text <= 0.03. Enforced by
   `contrast.test.ts` ("dark neutrals stay neutral").
2. **Identity is carried by the accent**, which is allowed on: the primary
   button, the active nav item, the active segmented option, focus rings and
   selection. Not on chart series.
3. **Chart series 1 is shared across views.** No view overrides
   `--color-series-1`, so a line is never mistaken for the accent or for a
   status colour, and a chart looks the same in every view.
4. **The dark accent is stepped**: fill (brightest) > mark > text in chroma,
   instead of one value used three ways.
5. **The shell follows the theme** through `--color-shell-*` tokens (light and
   dark values). The sidebar no longer stays dark in light theme and no
   component writes a raw hex for it.
6. Card edges and shadows lean on the accent far less (<= 18% of the edge
   gradient, <= 10% glow at rest).

Light-theme view palettes are unchanged except for (3).

## Consequences

- Dark Board/Topology lose most of their tint; the views are told apart by the
  accent and layout, not by wash.
- Chart colours no longer follow the view. Any new chart code must take series
  colours from the shared set.
- New dark tokens must be written as hex (the contrast test parses hex); derive
  them from OKLCH and keep the chroma caps above.
