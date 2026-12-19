# ADR 0002: Per-view panel layout and additive multi-field queries

- **Status:** proposed
- **Date:** 2026-12-19
- **Deciders:** project team, per [docs/ui-revamp-plan.md](../ui-revamp-plan.md)

## Context

The UI revamp (`docs/ui-revamp-plan.md`) adds four switchable layout styles to
the Dashboards view — Orbit, Ledger, Topology, Board — each a literal
re-creation of one design variant's composition. All four read the same
`PanelSpec` list from the same `dashboardsStore`, and all four support full
editing (add / edit / delete / drag / resize), not just Board.

That requirement — the same panel, independently positioned in four
differently-shaped grids — collides with two things `PanelSpec` currently
assumes:

1. **One layout per panel.** `panelSpecSchema.layout` is a single
   `{ x, y, w, h }` box. A drag in Ledger's two-tile layout would have to move
   the same panel in Board's twelve-column grid, which is not what "four ways
   to view the same dashboard" means — the views would fight over one shared
   position.

2. **One field per panel.** `panelSpecSchema.query.field` is a single string.
   Two of the chart types the revamp wants — a bubble scatter plotting two
   metrics against each other, and a radar comparing four or more — have no
   way to express "more than one field" in the current schema. This is sharper
   than it looks: schema v2 → v3 **deliberately removed** a prior
   `query.fields: string[]` in favour of the current singular `field`, so
   adding plurality back reverses a decision already recorded in
   `dashboardsStore.migrate()`.

Both changes touch `panelSpecSchema`, the one contract CLAUDE.md §2.2 names as
requiring a migration, a migration test, and a check of every reader
(`PanelEditor`, the grid, the query client, `repair.ts`, fixtures, the AI
layer) before anything else is built on top of it. They are decided together
here because both land in the same schema version bump.

## Decision

### Layout becomes per-view

```ts
// v3 (current)
layout: panelLayoutSchema,

// v4
layouts: z.object({
  orbit: panelLayoutSchema.nullable(),
  ledger: panelLayoutSchema.nullable(),
  topology: panelLayoutSchema.nullable(),
  board: panelLayoutSchema.nullable(),
}),
```

`null` means "not placed in this view's grid" — the panel still exists (its
query, options, and identity are shared across all four), it simply has no
slot in that one view. This gives the editor two distinct, honest operations
instead of one destructive one:

- **Resize / drag** writes only to `layouts[currentView]`.
- **Remove from this view** sets `layouts[currentView] = null`.
- **Delete** removes the panel from all four at once, unchanged from today.
- **Add** auto-slots into the current view via `gridEngine.findSlot`, and into
  the other three the same way at the same time, so a new panel is visible
  everywhere by default — hiding it from a view is always a deliberate action,
  never a side effect.

`gridEngine`'s maths (collision, compaction, slot-finding, clamping) does not
change. It already operates on abstract `Box[]`, with no knowledge of which
view it's serving; the only change at the call site is which view's slice of
`layouts` it's handed.

### Multi-field queries become additive

```ts
query: z.object({
  stream: z.string().min(1),
  field: z.string().min(1),
  extraFields: z.array(z.string()).default([]),   // new
  scope: ...,
  groupBy: ...,
  aggregation: ...,
}),
```

`field` remains the single required field every existing chart type reads;
`extraFields` is empty for all of them. Only bubble scatter (`fieldArity: 2`)
and radar (`fieldArity: "n"`) read it, declared per-type in the chart
registry (`shared/charts/index.ts`, built in the same phase). A v3 dashboard
parses unchanged under Zod's default — no migration function required for
this half, only a migration test proving it.

### Migration v3 → v4

1. `layouts.board = layout` for every existing panel — today's arrangement is
   preserved exactly.
2. `layouts.orbit`, `layouts.ledger`, `layouts.topology` are computed by
   running `gridEngine.findSlot` / `compact` over each panel, in the
   dashboard's existing panel order, against that view's column count.
   Deterministic — re-running the migration, or opening the same dashboard on
   two machines, produces the same result.
3. `query.extraFields` defaults to `[]` for every existing panel; no explicit
   step needed beyond the schema default.

`SCHEMA_VERSION` moves from 3 to 4. `migrate()` gains one more `if (from < 4)`
block alongside the existing v1→v2 and v2→v3 steps.

## Consequences

**Accepted costs**

- Every reader of `panel.layout` becomes a reader of `panel.layouts[view]`:
  `PanelEditor`, the grid component, `repair.ts`, the AI layer's panel
  construction, and every fixture and test that builds a `PanelSpec` by hand.
  This is the largest mechanical diff in the whole programme.
- A panel can now be "hidden" from a view without being deleted, which is a
  new concept the UI has to surface clearly (a visible, reversible "remove
  from this view" action) or it reads as a bug — a panel that exists but isn't
  shown somewhere, with no obvious why.
- `makePanel()` and any other `PanelSpec` constructor now has to decide initial
  placement in four views instead of one.

**Gains**

- The four view styles can genuinely differ in density and shape (Ledger's
  two or three large tiles vs. Board's dense twelve-column grid) without
  fighting over one shared position — this is the one property that makes
  live editing in all four possible at all.
- "Remove from this view" vs. "delete" becomes a real, honest distinction
  instead of one undifferentiated remove action.
- Radar and bubble scatter become buildable without a parallel, unrelated
  schema fork — `extraFields` is additive and ignored by every existing type.

**Blast radius**

`src/features/dashboards/domain/panelSpec.ts` (schema, `makePanel`),
`src/features/dashboards/data/dashboardsStore.ts` (`migrate`, `SCHEMA_VERSION`,
`addPanel`/`removePanel`/`setLayouts`), `src/features/dashboards/pages/*`
(grid, editor, panel menu), `src/features/ai/data/repair.ts` and
`src/features/ai/data/providers.ts` (panel construction from model output),
`src/test/factories.ts` and every fixture building a `PanelSpec` literal,
`shared/charts/index.ts` (new registry, declares `fieldArity` per type).

## Alternatives rejected

| Alternative | Why it lost |
| --- | --- |
| Board-only editing; Orbit/Ledger/Topology read-only | Rejected by the product decision in `docs/ui-revamp-plan.md` — editing is wanted in all four views, which is what forces this ADR to exist at all |
| One shared `layout`, views just re-flow it visually (CSS only) | Can't express "Ledger shows 3 tiles, Board shows 12" from one `{x,y,w,h}` — a resize in one view would always leak into the others |
| Per-view discriminated union on the whole `PanelSpec` | Correct in the abstract, but duplicates `query`/`options`/`meta` four times per panel for no reason — those are genuinely shared, only layout and visibility differ per view |
| Re-adding `query.fields: string[]` (reversing the v2→v3 removal wholesale) | v3 deliberately collapsed to one field because most chart types only ever need one; reverting it would make every reader handle an array again for no benefit to 17 of 19 chart types |
| Drop radar and bubble scatter instead of adding `extraFields` | Cheapest option, but gives up two of the twelve new chart types the revamp commits to; `extraFields` is small enough not to need this trade |

## Revisit when

- A fifth view style is added — the `layouts` object stops being four named
  keys and should become a `Record<string, PanelLayoutBox | null>` keyed by a
  view registry instead of a fixed union, so adding a view doesn't touch the
  schema again.
- `extraFields` grows past two consumers (radar, bubble scatter) — at that
  point a per-viz discriminated union on `query` (the alternative rejected
  above) becomes worth its duplication cost, because the grab-bag of optional
  fields starts being harder to reason about than the duplication it avoids.
