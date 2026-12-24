# ADR 0007: Each Dashboards view has its own chart palette

- **Status:** accepted
- **Date:** 2026-12-24
- **Deciders:** project owner
- **Revises:** ADR 0004, points 2 and 3

## Context

ADR 0004 shared one categorical palette across all views, so a chart line could
never be mistaken for a view's accent or for a status colour. The reference
mockups give each view its own chart colours, and the owner chose that look.

## Decision

1. Each view sets `--color-series-1` to `--color-series-4` in light and dark
   (`viewPalettes.css`). The values in `tokens.css` remain for pages with no view.
2. Status colours (`ok`, `warn`, `crit`, `stale`) stay shared and unchanged.
3. Because some series hues sit near status hues (Orbit orange and amber, Ledger
   lime and green), status is never carried by colour alone: threshold lines are
   dashed and say "warn" or "crit", status chips carry a word, and a stale series
   is dashed, grey and labelled.
4. Series 2 to 4 also differ by dash pattern, shown in the legend, since the
   colours within one view are close relatives.
5. Heat ramps (`--color-ramp-1..5`) are mixed from series 1 and the card surface.

## Consequences

- A chart looks different in each view.
- A new view palette needs four series values that reach 3:1 on its surface;
  `contrast.test.ts` enforces this.
- ADR 0004's other points (neutral dark surfaces, stepped accent) still hold.
