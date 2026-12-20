# UI revamp plan — one dashboard, four editable view styles

Status: **P0–P9 shipped, plus one post-P9 revision below.** v4's decisions
still hold except where §10 says otherwise.

**Decided across this review:**
- One design system app-wide (shell, nav, login, command palette unchanged) —
  **revised in §10**: Dashboards' own chrome and panels now carry a distinct
  accent colour per view style; the shell/nav/login/command palette are still
  untouched, which is the part of this line that was never in question.
- Four switchable layout styles of the one Dashboards view — Orbit, Ledger,
  Topology, Board — all reading the same panels, the same six streams.
- Editing (add / edit / delete / drag / resize) is live in **all four** styles,
  not just Board.
- The headline sentence, the reporting-health hero ring, and the topology
  graph are **fixed chrome** — computed from `shared/analytics` over whatever
  panels exist, never literal panels a user can drag or delete. Everything
  backed by a `PanelSpec` is editable everywhere; chrome is always present and
  always derived.
- Multi-field panels (radar, bubble scatter) use an additive
  `query.extraFields: string[]` (default `[]`) — no breaking change to the v3
  schema's single-field shape.
- Default style for new and existing users is **Board** — today's behaviour,
  so nobody's dashboard changes on first load after this ships.
- Branding stays **BytePrism** throughout; no per-style wordmark.

Live editing in all four forced a real schema change: `layout` (one box)
becomes `layouts` (one box per style), since the same panel needs a different
position in each grid. See §2.2 before touching `panelSpec.ts`.

---

## 1. What was decided

| Question | Answer |
| --- | --- |
| Scope of the 4 variants | Four layout styles of the existing Dashboards view, literal re-creations of A/B/C/D's composition, each with its own look (colour, type, density) |
| Panel data | Identical panel set — all four styles read the same `PanelSpec` list from the same `dashboardsStore` |
| **Editing** | **Live in all four styles.** A panel added, resized or removed in any style is the same panel everywhere; only its position within that one style's grid is local to it (§2.2) |
| Chart vocabulary | Full set, ~19 types |
| Panels with no fleet data | Translate to fleet terms (§4, unchanged) |

---

## 2. What the four styles actually are

| Nav label | Source | What it looks like | Fixed chrome (not a panel) |
| --- | --- | --- | --- |
| **Orbit** | Variant A | KPI strip, reporting-health radial hero, card grid below | Headline sentence, root-cause card, hero ring |
| **Ledger** | Variant B | One large headline sentence, one dominant chart, supporting tiles | Headline sentence, breach-annotated hero chart |
| **Topology** | Variant C | Fleet → region → model → device graph as centrepiece, panel strip beside/below it | The graph itself, the node-details rail |
| **Board** | Variant D | Today's free-form grid, full chart gallery, densest | None — it's all panels |

All four now support the full panel-editing surface: the ask bar, the
side-sheet editor, drag, resize, duplicate, delete. The difference between
"editable" and "fixed chrome" is not *which style* you're in, it's *what kind
of element you're looking at*:

- **Panels** (anything backed by a `PanelSpec`) are editable everywhere.
- **Chrome** (the headline sentence, the reporting-health hero ring, the
  topology graph, the root-cause card) is computed from `shared/analytics`
  over whatever panels currently exist in that style's grid. It is always
  present and always derived — there is nothing to drag, because there is
  nothing stored to drag. Deleting the panel that feeds a stat does not delete
  the chrome; the chrome just recomputes over what's left.

**Confirmed.** Chrome stays fixed and computed; only `PanelSpec`-backed panels
are editable. A headline or hero-ring viz type that a user could add/remove
like any other panel was considered and rejected — it would let someone delete
Orbit's headline and Orbit would stop looking like Orbit.

### 2.1 Why this needs a schema change, and why it's bigger than it sounds

`PanelSpec.layout` is currently one box: `{ x, y, w, h }`. The moment editing
is live in all four styles, one box isn't enough — Orbit's card grid, Ledger's
two-or-three-tile layout, Topology's side strip and Board's dense 12-column
grid are different shapes, so the *same panel* needs a different position and
size in each. A drag in Ledger must never move the panel in Board.

```ts
// panelSpec.ts — v3 -> v4
layout: panelLayoutSchema,                                    // v3, one box

layouts: z.object({                                            // v4
  orbit: panelLayoutSchema.nullable(),
  ledger: panelLayoutSchema.nullable(),
  topology: panelLayoutSchema.nullable(),
  board: panelLayoutSchema.nullable(),
}),
```

`null` means "not placed in this style's grid" — the panel still exists (its
query, its thresholds, its identity) but doesn't occupy a slot there. This is
how "remove from this view" and "delete the panel" become two different,
honest actions instead of one destructive one:

- **Resize / drag** writes only to `layouts[currentStyle]`.
- **Remove from this view** sets `layouts[currentStyle] = null`.
- **Delete** (unchanged) removes the panel from all four at once.
- **Add** (ask bar or "+ panel") auto-slots into the current style via
  `gridEngine.findSlot`, and is auto-slotted into the other three the same way
  at the same time — so a new panel is visible everywhere by default, and a
  user has to deliberately hide it from a style rather than deliberately
  surface it.

### 2.2 Migration v3 → v4

Every existing dashboard has one `layout` per panel today. The migration
computes all four `layouts` at once, so nothing goes missing the day this
ships:

1. `layouts.board = layout` (unchanged — today's arrangement is preserved exactly).
2. `layouts.orbit`, `layouts.ledger`, `layouts.topology` are computed by running
   `gridEngine.findSlot`/`compact` over each panel **in the dashboard's existing
   panel order**, against that style's column count. Deterministic, so re-running
   the migration (or opening the same dashboard on two machines) produces the
   same layout.

This is a core schema change — not a quiet edit. Per CLAUDE.md §2.2 and §3, it
needs an ADR (filed: [ADR 0002](adr/0002-panel-layout-per-view-and-multi-field-queries.md)),
a migration test opening a v3 dashboard and asserting all four `layouts` are
populated and valid, and a check of every reader (`PanelEditor`,
`DashboardGrid`, `repair.ts`, the AI layer, fixtures) for the renamed field.

---

## 3. Architecture of the change

### 3.1 One design system, one exception

Unchanged from v2: the shell, nav, login and command palette keep the current
Depot tokens, untouched. Only the Dashboards page root carries a style
attribute:

```
<div data-dash-view="orbit|ledger|topology|board" data-theme="light|dark">
```

```
features/dashboards/
  views/
    tokens/{orbit,ledger,topology,board}.css   values per style, both themes
    OrbitView.tsx       chrome (headline, hero ring) + <PanelGrid view="orbit">
    LedgerView.tsx       chrome (headline, hero chart) + <PanelGrid view="ledger">
    TopologyView.tsx     chrome (graph, details rail) + <PanelGrid view="topology">
    BoardView.tsx        <PanelGrid view="board">  — no chrome, this is today's view
    ViewSwitcher.tsx     segmented control, also in the command palette
  data/                 dashboardsStore gains layouts (plural), same persistence model
  domain/
    panelSpec.ts         layouts schema (§2.2)
    gridEngine.ts         unchanged — it already operates on Box[], agnostic of style;
                          each view just passes it a different column count and its
                          own slice of `layouts`
  pages/
    PanelGrid.tsx         was DashboardGrid; now takes `view` and reads/writes
                          `panel.layouts[view]` instead of `panel.layout`
    PanelEditor.tsx        unchanged — it edits query/options, which are shared,
                          never layout
```

`gridEngine`'s maths (collision, compaction, slot-finding, clamping) does not
change — it never knew about styles, it operates on abstract boxes. What
changes is one call site: which style's slice of `layouts` it's handed.

### 3.2 Two existing import violations still get fixed first

Unchanged from v1/v2 — `Panel.tsx` and `UplotChart.tsx` both reach into
`features/ai/domain/*`. Move `stats.ts` and `narrate.ts` to
`shared/analytics/`, since all four styles' chrome now depends on them.

### 3.3 The chart library still needs a registry

Unchanged from v2 — `bodies.tsx`'s switch statement becomes `VIZ_REGISTRY` in
`shared/charts/`, ~19 types, so Board's full gallery (and anything the other
three borrow from it) stays mechanically checkable against the six states.

### 3.4 State: which style is active

```ts
// app/uiStore.ts
dashView: "orbit" | "ledger" | "topology" | "board"   // default "board"
```

URL-synced like scope (`?view=orbit`), so a style is shareable and survives
refresh.

---

## 4. Translating the observability mocks to fleet terms

Unchanged from v1/v2 — the mapping table still holds; only "which panel is
chrome vs editable" changed, not what each panel represents:

| Mock panel | Fleet translation | Style | Kind |
| --- | --- | --- | --- |
| Error budget radial (72%) | Reporting-health budget — share of expected readings received over 30 days, vs a 99.5% target | Orbit | chrome |
| Root-cause / Copilot card | `narrate()` over computed stats, inputs shown as chips | Orbit | chrome |
| Availability-vs-SLO + incident annotations | Freshness over time with breach markers | Ledger | chrome |
| Service map / topology | Fleet → region → model → device graph | Topology | chrome |
| Logs panel | The existing `logs` stream | Topology | panel |
| Inline query box | The existing Ask bar, repositioned inline | Topology | — (UI, not a panel) |
| Cloud spend treemap | Energy delivered (kWh) by fleet / model / charger type | Board | panel |
| Checkout funnel | Device health funnel: in fleet → reporting → fresh → within thresholds → healthy | Board | panel |
| Golden signals radar | Normalised score across SOC, temp, SOH, freshness, speed | Board | panel (needs §5.1) |
| GPS bubble map | `gps.lat`/`gps.lon` scatter, bubble = count, colour = health | Board | panel |
| **Trace waterfall / slowest spans** | **Dropped** — no spans exist | — | — |

---

## 5. Chart vocabulary

Unchanged from v1/v2: uPlot for time-dense charts, hand-rolled SVG otherwise,
12 new types, no new dependency.

### 5.1 Multi-field panels — confirmed

Bubble scatter and radar need more than one field. **Confirmed: additive
`query.extraFields: string[]`** (default `[]`), registry declares each chart's
`fieldArity`. Covered by the same ADR as §2.2's `layouts` change:
[ADR 0002](adr/0002-panel-layout-per-view-and-multi-field-queries.md), since
both touch `panelSpecSchema` in one release.

---

## 6. Phases

Larger than v2's Board-only-editing plan, because editing live in all four
means each style needs its own working grid instance, not a read-only
renderer plus one editable grid.

| Phase | Work | Rough size |
| --- | --- | --- |
| **P0** Foundations — **done** | [ADR 0002](adr/0002-panel-layout-per-view-and-multi-field-queries.md) filed, covering `layouts` (§2.2) + `extraFields` (§5.1); moved `stats`+`narrate` to `shared/analytics`, fixing all three existing cross-boundary imports (`Panel.tsx` ×2, `UplotChart.tsx` ×2 — a third, undocumented one was found in the same file and fixed alongside) | 2 days |
| **P1** Schema migration — **done** | `panelSpecSchema` v3→v4 shipped: `layouts` (per view, nullable) + additive `query.extraFields`; migration clones Board's arrangement into the other three on upgrade; every reader updated (`addPanel`/`removePanel`/`setLayouts` in the store, `DashboardGrid`). `repair.ts`/providers/fixtures needed no change — they build panels through `makePanel`'s unchanged convenience `layout` param. 5 new tests, `npm run verify` green including all 10 E2E journeys | 3 days |
| **P2** Chart registry — **done** | `bodies.tsx` split into `shared/charts/types/*.tsx` (one file per type, plus a new `TimeseriesBody` extracted from Panel.tsx's inline JSX) behind `VIZ_REGISTRY`; `Panel.tsx` now dispatches generically through it instead of a switch. The vocabulary of viz ids moved to `shared/charts/registry.ts` (features import it, not the reverse — `SNAPSHOT_VIZ` retired, superseded by the registry's `mode`). Found and fixed one real gap while moving: `GaugeBody`'s number didn't adopt the stale colour (its arc already did). Added coverage for the four types that had none (Gauge/StateTimeline/Histogram/Timeseries), plus a registry-level test that every id renders live+stale data without throwing. `npm run verify` green | 2 days |
| **P3** Generalise the grid — **done** | `DashboardGrid` → `PanelGrid`, now taking a `view` prop and reading/writing `layouts[view]` throughout; `setLayouts(view, boxes)` and a new `hideFromView(id, view)` mutator in the store; per-view column count lives in `domain/viewLayout.ts` (all four at 12 for now — nothing to tune against until P4/P6–P8 build each view's own chrome). **Scope note:** `hideFromView` is built and tested at the store level, but *not* wired to a menu button yet — with only Board live, hiding a panel from the one visible view would be a dead end with no way back until P4's switcher exists. Verified live in the browser: keyboard resize (6×7 → 8×7) persists through reload. `npm run verify` green | 2–3 days |
| **P4** View infra — **done** | `dashView` in `uiStore`, persisted, default `board`; `app/useDashViewUrlSync.ts` (`?view=`), merge-based like scope's own hook so neither clobbers the other's params; `ViewSwitcher` in the header and the command palette; `features/dashboards/views/` holds `BoardView` (unchanged) and placeholder `OrbitView`/`LedgerView`/`TopologyView` — each honestly labelled "not built yet" but backed by the *real*, fully editable `PanelGrid` for that view, not a dead page. Verified live in the browser and with 3 new E2E journeys (switch+reload, scope survives a view change, same panels visible in all four). `npm run verify` green | 1–2 days |
| **P5** New chart types — **done** | Batches 1–3 (donut, box plot, heatmap, range bars, uptime strip, funnel, treemap, calendar, energy bridge) verified by hand in the browser; see prior notes. **Batch 4: bubble scatter, radar, geo scatter** — the real multi-field work ADR 0002 anticipated. `SnapshotRow` gained an additive `extraValues?: number[]`, the Worker's snapshot path now samples and validates fields past the first the same way it validates the primary one, `Panel.tsx` requests `[field, ...extraFields]`, and `PanelEditor` gained a second-field picker (arity 2) / multi-select (arity "n", radar requires 3+ axes or says so). Radar reuses the same previous-period query energyBridge added, for an optional comparison overlay. All 256 tests, typecheck, lint, build (172.52 KB gz) and all 13 E2E pass. Verified live in the browser on Fleet SOC: bubble scatter (SOC × pack voltage, scattered dots), radar (SOC/pack current/pack voltage, 3-axis filled polygon), geo scatter (GPS lat × lon, points coloured by health) — all render correctly and persist through the editor's Done button (confirmed "Close editor"/Escape reverts unsaved changes, which is documented behaviour, not a bug). Dashboard reset to seed afterward | 5–7 days |
| **P6** Orbit — **done** | `OrbitChrome` above `PanelGrid view="orbit"`: a computed headline, a root-cause card and a reporting-health hero ring, plus a 4-up KPI strip (devices in fleet, reporting now, panels watched, crossing a threshold). All of it is derived, never stored: `domain/orbitChrome.ts` (`summarizeOrbit`, `pickWorstSignal`, `reportingBudget`) is pure and unit-tested on its own, with no React or query dependency. One `OrbitSignalProbe` mounts per Orbit panel that defines a threshold, asking the exact question Panel.tsx's own "Explain" button asks (`domain/panelQuery.ts`'s `buildPanelRequest`, pulled out so the two can't drift) and reporting its `computeStats` result up; the worst one becomes the root-cause sentence, same `shared/analytics` machinery as every panel. The hero ring reads a dedicated, panel-independent heartbeat query (`device_shadow.online`) so it's present even on a dashboard with nothing tracked yet. Panels stay fully editable in Orbit — chrome recomputes the moment a panel is added, edited or removed, nothing to drag. 20 new unit/component tests, `views.spec.ts` updated (Orbit's "not built yet" notice replaced by the real chrome) plus one new E2E journey. All 276 tests, typecheck, lint (2 new warnings, same pre-existing `Date.now`-in-`useMemo`/intentional-extra-dep pattern Panel.tsx already carries), build (174.19 KB gz) and all 14 E2E pass. Verified live: headline, KPI strip, ring and root-cause card all track the seeded fleet's rising cell temperature correctly, converge after a view switch, and vanish cleanly when switching away | 2–3 days |
| **P7** Ledger — **done** | `LedgerChrome` above `PanelGrid view="ledger"`: a two-line headline ("Fleet held N% reporting this window." + a clean/breaching subheadline), a 4-up KPI strip (reporting, peak value, breaches, first breach) and a dominant hand-rolled SVG hero chart — the worst breaching tracked panel, or the first tracked one when the fleet is clean, drawn with dashed threshold lines, vertical breach markers and labelled pills ("crit · 62.0 °C · first 1h ago"), same honest voice as the mock's "Availability vs SLO" without fabricating an MTTR we have no resolution event to compute. `domain/ledgerChrome.ts` (`summarizeLedger`) is pure and reuses Orbit's signal shape/ranking (`orbitChrome.ts`'s `pickWorstSignal`/`countBreaching`/`reportingBudget`) rather than re-deriving it — the two views ask the same question in a different voice. `OrbitSignal` grew a `series` field so the hero chart can draw from the exact data its own panel shows, with no second query path to drift from the first. Same `OrbitSignalProbe` reused unchanged. 6 new unit tests, 3 new component tests, 2 new E2E journeys (one per headline state). All 283 tests, typecheck, lint (one more of the same pre-existing `Date.now`-in-`useMemo` pattern), build (175.34 KB gz) and all 15 E2E pass. Verified live: hero chart renders the real pack-temperature series with correct threshold lines and markers; Topology and Board are unaffected by the switch | 2–3 days |
| **P8** Topology — **done** | `TopologyChrome` above `PanelGrid view="topology"`: a deterministic fleet → region → model → firmware graph (`domain/topologyGraph.ts` — `buildTopology`, `layoutTopology`, `nodeHealthLevel`, all pure, no query involved) and a details rail for whichever node is selected. Built straight from the seeded catalog (`shared/catalog/fleet.ts`'s `selectDevices`/`Device.health`), not a query result, since the structure and the real health counts are already synchronous, deterministic data — there is nothing here to load, only to recompute when the scope changes. Firmware, not the device, is the leaf: at fleet scale a node per device would be unreadable, so grouping stops one level before that (≤14 nodes for a 1200-device fleet). Nodes are real buttons (`aria-pressed`, keyboard-operable), a breadcrumb and the rail update on selection, and the rail's four health counts always sum to the selected node's own total — never a number the graph disagrees with. Region renders as a single node today (this seed data has exactly one region per fleet) but the level is kept for a fleet that one day has more than one. **Scope cut, noted rather than silently dropped:** the ask bar stays in the page header instead of being duplicated inline beside the graph, and there's no synthetic "live traffic" on the edges (no such signal exists to show honestly) — left for a later pass, non-blocking. 10 new domain unit tests, 3 new component tests, 1 new E2E journey. All 296 tests, typecheck, lint (no new warnings), build (176.65 KB gz) and all 16 E2E pass. Verified live: clicking a model node moves the breadcrumb, details rail and selection ring correctly; health counts check out (1125/55/17/3 of 1200); Board, Orbit and Ledger are unaffected by the switch | 4–5 days |
| **P9** Hardening — **done, one finding left open** | **Contrast:** `shared/design/contrast.{ts,test.ts}` parses tokens.css directly (one source of truth, never a hand-copied palette) and checks every text/UI-component pair the chrome actually draws, both themes — a genuine regression test, since it failed first: `--color-ok` and `--color-line-strong` had no dark-mode value distinct enough from dark surface (2.75:1 and 2.86:1, both under the 3:1 non-text floor the token file's own comments already claimed for them). Fixed with new dark values (both now 4.3–4.9:1); 42 tests. **"Remove from this view" reversibility:** `hideFromView` was built in P3 but never reachable from the UI; added a menu button plus `showInView` (its undo) and a "N panels hidden from this view" disclosure with a "Show here" per panel — the DoD item this closes. 4 new store tests, 4 new component tests, 2 new E2E journeys (edit-in-Orbit persists into Board; remove/show/delete are distinct and reversible). **Keyboard:** Topology's 14 graph nodes are real `<button>`s (confirmed `tabIndex=0` on every one); Orbit/Ledger's chrome has no custom interactive controls to lose focus on. **Perf re-measure, the one finding left open:** loaded the 24-panel stress dashboard on all four styles — frame p95 was 33–334 ms depending on the sample window, **on Board as much as on Topology**, i.e. a pre-existing condition P6–P8's chrome did not cause and P9 does not fix; documented honestly in README rather than claimed as met. All 346 tests, typecheck, lint (no new warnings), build (176.98 KB gz) and all 18 E2E pass. Docs (README, this plan) updated | 3 days |

**Total: roughly 26–32 working days** — larger than v2's 19–24, because four
live grids cost more than one live grid plus three read-only renderers. Still
smaller than v1's app-wide-skins reading (26–29) by comparison, but only
because v1 also included new routes this version doesn't have.

P6–P8 are independent of each other once P0–P5 land.

---

## 7. Risks

| Risk | Impact | Mitigation |
| --- | --- | --- |
| **A panel invisible in 3 of 4 styles reads as a bug, not a feature** | High | "Add" auto-slots into all four by default (§2.2); hiding from a style is always a deliberate, undoable action with its own menu item, never a side effect of an unrelated edit |
| **Four separate layout maps drift** (a panel resized differently everywhere looks fine; one that's huge in Board and missing in Orbit might not) | Medium | Migration seeds all four sensibly on day one (§2.2); no further mitigation needed beyond "remove from this view" being visible and reversible in the UI |
| **Schema change lands wrong** — `layouts` touches every reader | High | One ADR, one migration test per CLAUDE.md §2.2, checked against `repair.ts` and the AI layer explicitly, since those are the easiest to miss |
| Styles drift into literally different apps (duplicated grid logic) | High | `gridEngine` and `PanelGrid` are shared, parameterised by `view` — never forked per style |
| Chrome (hero ring, headline, graph) vs panel line is confusing to a user | Medium | One clear rule in copy and the panel menu: "this is computed from your panels, not a panel itself" — shown once, not re-explained per style |
| 19 chart types × 6 states forgotten somewhere | High | Registry + parameterised test, unchanged |
| Topology's graph layout is non-trivial | Medium | Deterministic, seeded, unit-tested like `gridEngine` |
| Bundle budget (250 KB gz, ~162 KB today) | Medium | No new chart dependency; SVG for new types; `React.lazy` per style |
| Perf budget at 24 panels with heavier chart types, now across 4 live grids | Medium | Re-measure after P5 using existing footer instrumentation |

---

## 8. Open questions

All blocking questions are resolved (see the decisions listed at the top).
Remaining, non-blocking — can be settled during P0 without changing the plan:

1. Should the 24-panel stress dashboard double as Board's full-gallery demo
   and the perf re-measure baseline?
2. `Data Visualization models.fig` still could not be read — binary Figma
   file, only the 8 PNG exports were available. Export the frames as PNG, or
   share a Figma link via the Figma connector (`/mcp`), if it holds more.

---

## 9. Definition of done for the programme

- [x] `npm run verify` green
- [x] All 4 styles, both themes, pass the automated contrast test (`shared/design/contrast.test.ts` — the shared base tokens checked once, each view's own accent/series-1 override checked per view per theme since §10; 8 combinations, 69 assertions total)
- [x] Every registered chart type renders all six states (parameterised test — `shared/charts/registry.test.tsx`)
- [x] All four styles are fully keyboard-operable, including drag/resize (PanelGrid's existing keyboard path is shared by all four; Topology's graph nodes are real buttons)
- [x] Scope and active style both survive navigation/refresh via the URL
- [x] A panel added/edited in any style is visible in the other three by default
- [x] "Remove from this view" and "delete" are distinct, both reversible where panel data allows (P9)
- [ ] **Frame p95 ≤ 16.7 ms on the 24-panel dashboard — not met.** Re-measured in P9 at 33–334 ms depending on the sample window, on unmodified Board as much as on Topology: a pre-existing condition, not a regression from P6–P8's chrome. Needs its own perf pass (see README's Known gaps); left open rather than marked done
- [x] Bundle ≤ 250 KB gzipped (176.98 KB gz at the end of P9)
- [x] No raw hex outside `shared/design/tokens.css` and the one per-view override file it was always going to need, `features/dashboards/views/viewPalettes.css` (§10) — the app-shell's own pre-existing chrome (sidebar/topbar) is the one carve-out, unchanged from before this programme and out of its scope
- [x] No feature importing another feature's `data/` or `domain/`; no `shared/` importing `features/`
- [x] `PanelSpec` v3→v4 (`layouts`) and `extraFields` both carry migration tests

---

## 10. Post-P9 revision: navigation and per-view identity

Feedback after P9 landed, against a live demo: the view switcher read as a
page-local toggle, not navigation, and — more substantially — the four styles
did not actually look distinct enough to use for a demo. Re-reading the
reference mocks side by side with the shipped app, the gap was real: Orbit,
Ledger, Topology and Board all drew from the exact same token set, so only
layout and copy changed between them. "One design system app-wide" (§0/§3.1)
had been read as covering Dashboards' own chrome too, which overcorrected —
the shell/nav/login/command palette were always meant to be the part that
never changes; the four view *styles* were always supposed to have their own
look (§1's own table: "each with its own look (colour, type, density)").
Asked directly rather than assumed, given two explicit choices:

1. **Where does the switcher live?** → the left sidebar, as a list nested
   under "Dashboards" (matching every reference mock's own nav tree), keeping
   the names Orbit/Ledger/Topology/Board exactly as they were.
2. **How distinct should each style read?** → each gets its own accent colour
   matching its mock's identity (Ember Orbit's orange, Volt Ledger's lime,
   Paper Topology's blue, Prism Board's violet), not one shared colour
   reskinned per layout.

### 10.1 What changed

- **Navigation.** `ViewSwitcher` moved out of `DashboardPage`'s header into
  `AppShell`'s sidebar, nested under the "Dashboards" link, styled with the
  shell's own existing `nav-link`/`nav-link-active` classes rather than the
  Dashboards token system — it is shell chrome now, not a page-local control,
  and the shell's own colours are still untouched by this.
- **Scroll layout.** `.app-shell`/`.main-column` now fix at `100vh` with
  `overflow: hidden`; `.sidebar` and `.main-column > .main-content` each carry
  their own `overflow-y: auto`. The nav and the top bar stay in place; only
  the page body scrolls — this was a plain bug (the whole document scrolled
  as one piece before), not a style decision.
- **Per-view palette, scoped narrowly.** `features/dashboards/views/viewPalettes.css`
  defines `--color-accent(-ink|-weak)` and `--color-series-1` — the dominant
  chart colour — per `[data-dash-view="orbit|ledger|topology|board"]`, applied
  via that attribute on `DashboardPage`'s own root (set from `useUi`'s
  `dashView`, already the source of truth for which view is active). Every
  status colour (`--color-ok/warn/crit`, `--color-stale`) and the remaining
  three categorical series stay the one shared, contrast-checked set: a
  breach must read the same crit red everywhere, so only the *brand* colour —
  never a meaning-bearing one — is allowed to vary per style. Because every
  chart body and every chrome component already reads colour through these
  CSS custom properties rather than a hardcoded hex, recolouring per view
  needed no changes to the chart `Body` components themselves.
- **One real bug found doing this:** `UplotChart`'s colour lookup read
  `getComputedStyle(document.documentElement)` — always the page root, never
  wherever the chart actually sits — so a scoped override on
  `[data-dash-view]` was invisible to it. Fixed to read from the chart's own
  host element, where the cascade actually resolves the override; `themeKey`
  (which already forces the uPlot instance to recreate on a colour-scope
  change) now folds in `dashView` alongside `theme` so switching styles
  recolours an already-mounted line chart, not just a freshly mounted one.
- **Board is included**, deliberately, even though "today's behaviour, so
  nobody's dashboard changes on first load" (§0) was true of *layout* and
  stays true — Board's grid, density and default-view status are exactly as
  they were. Its *colour* does change (violet accent, "Prism"), because the
  request named all four variants by their reference mocks, Board/Prism
  included, and a fourth style left looking like "no style" would undercut
  the very point of this revision.

### 10.2 Verification

`shared/design/contrast.test.ts` extended: the shared base pairs are checked
once per theme as before, plus every `[data-dash-view]` override (accent on
surface, series-1 on surface, accent-ink on accent, ink on accent-weak) is
checked per view per theme — 8 view/theme combinations, 69 assertions in
total. `npm run verify` green (373 tests, 18 E2E, build 177.03 KB gz).
Verified live: the sidebar list switches views and the body scrolls
independently of a fixed nav/header; each of the four styles shows its own
accent colour on buttons, active-state controls, and — once the `UplotChart`
fix landed — its line and bar charts too, in both themes.

## 11. Mock-fidelity pass (Orbit, Ledger, Topology, Board)

Prompted by "replicate the mocks": each view now has its own panel set and
arrangement, and its own chrome built to its reference image.

- **One dashboard, four panel sets.** The seed holds 30 panels; a
  `VIEW_LAYOUTS` table in `dashboardsStore.ts` gives each view the boxes it
  uses and `null` (hidden, restorable from the "N panels hidden" list) for the
  rest. Board carries every chart type; Orbit 14; Ledger 5; Topology 3.
- **Chrome, all computed from real data.** Orbit: full-bleed dial, side stats,
  root-cause card. Ledger: headline, KPI row, hero chart with data-derived
  breach bands, a "Fleet health" score (plain mean of four readable signals,
  missing ones left out). Topology: KPI strip, left-to-right fleet graph,
  likely-cause callout from device health, selected-node rail.
- **Page header** restyled as pills (breadcrumb, Live pill, Share, + Add panel);
  the same real controls, no decorative ones.
- **Query scheduling.** `queryClient.ts` queues requests and sends one at a
  time, `"high"` priority first, with a watchdog. View chrome passes
  `HIGH_PRIORITY` so it is not stuck behind a page of panels.
- **Fixes found while reviewing:** state timelines coloured only vehicle modes,
  so log severity was invisible (now `error`/`warn`/`info` are mapped); range
  bars drew ~400 overlapping bars (now folded to 40 buckets); the "6s ago" badge
  and hidden edit buttons squeezed narrow panel titles away.
- **Known gaps:** no event/log/trace streams yet (Ledger's incidents list,
  Topology's log table, Board's trace waterfall); Topology's log panel is a
  severity stripe, not a table.

### 11.1 Red / amber / green — where it applies

Colour is a verdict, so it is only used where the data carries one.
- **Reporting share** (dial arc, Orbit's Silent devices, Ledger's Reporting, every
  panel's "N not reporting" footer): green at the 99.5% target, amber 90–99.5%,
  red below 90% — one rule, `reportingLevel`.
- **Breaches** (Orbit, Ledger, chips): red if any tracked panel is critical,
  amber if the worst is a warning, green when all are clear.
- **Ledger health score** (ring, 80/60 cut-offs) and its bars: reporting, battery
  health and thermal headroom are judged; **charge is deliberately neutral grey**.
- **Topology KPIs**: judged only for fields with catalog limits (peak cell temp).
- **Never judged**: SOC, speed, voltage, counts, "charging now" — a number with
  no good or bad direction stays neutral ink.

### 11.2 Expanded panels — charts scale, they do not float

The expanded view (PanelModal) exposed charts that were drawn at a fixed small
size. Rules now: a chart takes the space its panel gives it and keeps its own
proportions. Donut, gauge and radar scale (square/meet viewBoxes, no pixel caps);
scatter charts draw to the measured aspect ratio (`useElementSize`) so a dot is
round at any panel shape; strip charts (state timeline, uptime) grow with the
height (`stripThickness`); the table scrolls inside the panel; the funnel and
bar rows thicken. Charts that were already rectangles-by-design (heatmap,
treemap, box plot, bridge, histogram, line) were left as they are.

## 12. Colour pass — vivid, per-variant, still contrast-checked

The earlier palette was dull because one accent value did three jobs (button
fill, thin mark, text) and so had to be dark enough for text. It is now three:
`--color-accent` (vivid fill, with `--color-accent-ink` on it), `--color-accent-mark`
(thin marks: focus ring, selected border, strokes, dots; >= 3:1) and
`--color-accent-text` (text/links; >= 4.5:1). Each Dashboards view carries a full
palette in \`viewPalettes.css\` (canvas tint, neutrals, accent trio) — Orbit warm
peach + orange, Ledger cool grey-green + lime, Topology blue-grey + royal blue,
Board lavender + violet — in light and dark. The base set got emerald/amber/red
status colours (with text-safe \`-ink\` variants, including a new \`--color-ok-ink\`)
and cyan/pink/amber for chart series 2–4. contrast.test.ts now checks every text
and mark pair on the canvas, surface and sunken card for each view in each theme.
