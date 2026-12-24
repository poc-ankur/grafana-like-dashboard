# Plan: chart colours, treatments and chips

**Status:** approved and implemented. See ADR 0007.

## 1. Decisions taken

| Topic | Decision |
| --- | --- |
| Palette | Each Dashboards view gets its own chart palette, as in the mockups |
| Heroes | Colours and chips only; layouts stay. No deploy, incident or SLO data is invented |
| Treatments | Soft area fill, tooltip card, cleaner axes, rounded bars over tracks |
| Chips | Status in panels, freshness and stale, hero and root cause, new change chips |
| Colour clashes | Keep the mockup hues; status is always carried by more than colour |

## 2. What the mockups do well

- **Topology:** one calm colour for normal, one hot colour for the problem.
- **Orbit:** one orange ramp across heatmap, treemap and rings reads as one family.
- **Ledger:** grey for the secondary line and unused track, so lime marks the main one.
- **All:** pale tinted pills with a dot and a word; legends that double as small bar rows.

Not to copy:

- The light Board heatmap appears to draw its lowest cells darkest. Our ramps run
  pale to strong in light theme and dim to bright in dark.
- Raw lime and pastel strokes on white are too faint. The values below are darker.

## 3. Palettes

Every value below is at least 3:1 against its view's card surface.

| View | Theme | Series 1 | Series 2 | Series 3 | Series 4 |
| --- | --- | --- | --- | --- | --- |
| Orbit | light | `#ea5a0a` | `#8a7f76` | `#9a3412` | `#231a14` |
| Orbit | dark | `#ff9044` | `#a39a93` | `#ffc59a` | `#c2683a` |
| Ledger | light | `#5f8f00` | `#232a18` | `#7d8a68` | `#3d6300` |
| Ledger | dark | `#aadb48` | `#edf0ea` | `#83887d` | `#6f9a2a` |
| Topology | light | `#2b59ff` | `#6b7a94` | `#1b3696` | `#0f1b2d` |
| Topology | dark | `#7498ff` | `#9da5b1` | `#c3d2ff` | `#5b78d0` |
| Board | light | `#7a4dff` | `#0891b2` | `#db2777` | `#5f8f00` |
| Board | dark | `#af97ff` | `#22d3ee` | `#f472b6` | `#a3e635` |

**Risk:** in Orbit, Ledger and Topology the four series are close relatives, and
contrast against the card does not prove they can be told apart from each other.
Series 2 to 4 therefore also get their own dash patterns, shown in the legend, and
each palette is checked with a colour-vision simulation before it is accepted.

Each view also gets a five-step ramp of its series-1 hue for heatmap, calendar,
treemap and map shading.

## 4. Keeping status readable

Status tokens (`ok`, `warn`, `crit`, `stale`) do not change in any view.

- Threshold lines stay dashed and gain the word: "warn 55 °C", "crit 62 °C".
- Breaches and outliers keep their ring or marker shape.
- A stale series stays grey and dashed, with no area fill.
- Every status chip has a word, not only a dot.

## 5. Chart treatments

| Treatment | Applies to | Notes |
| --- | --- | --- |
| Soft area fill | Single-series line charts, stat sparklines, Ledger hero | Gaps stay gaps; nothing is filled across missing readings |
| Tooltip card | Line charts | Time, series name, value; says "stale" or "no reading"; new code in `UplotChart.tsx` |
| Cleaner axes | Line charts, histogram | No vertical gridlines, faint horizontal ones, fewer labels |
| Rounded bars over tracks | Bar, funnel, histogram, donut legend, range bars | Zero stays visibly zero: no minimum rounded stub |

## 6. Chips

One shared `Chip` component in `shared/ui/` (tint, dot, word).

- **Status:** table rows, health legends, state timeline legend.
- **Freshness:** "stale" stays a warning chip. The quiet "3s ago" becomes a neutral
  chip and is still hidden on narrow panels.
- **Heroes and root cause:** Orbit root-cause chips, Ledger breach labels, Topology
  node health.
- **Change (new):** ▲▼ on stat tiles, using the change already computed. Neutral
  tint, because a rise is good for some readings and bad for others. Not shown on
  stale data.

## 7. Heroes

| View | Change |
| --- | --- |
| Orbit | Chips and node labels. The dial keeps status colours and its current layout |
| Ledger | Lime main line with area fill, breach pills; health ring keeps status colours |
| Topology | Blue for normal nodes and links; degraded and dead stay amber and red; selection stays the accent |
| Board | No hero; panels only |

## 8. Phases

Each phase ships with tests and leaves `npm run verify` passing.

1. **Record the decision.** ADR 0007, replacing points 2 and 3 of ADR 0004.
2. **Palettes and ramps.** Tokens in `viewPalettes.css`. In `contrast.test.ts`,
   replace "no view overrides series-1" with 3:1 checks for every view and series.
   Dash patterns. Confirm charts redraw when the view or theme changes.
3. **Chips.** The shared component, then each use in section 6.
4. **Line charts.** Area fill, axes, tooltip.
5. **Other charts.** Bars and tracks, heatmap and treemap ramps.
6. **Heroes.** Section 7.
7. **Review.** Both themes, all four views, narrow panels, the 24-panel stress
   dashboard for performance, and a colour-vision check.

## 9. Before starting

The hero restyle, gauge animation and panel card work are still uncommitted.
Commit them first, so this work can be reviewed and reverted on its own.

The last full browser-test run did not pass in one go (the dev server stopped and
the machine was low on memory). Get one clean `npm run verify` before phase 1.
