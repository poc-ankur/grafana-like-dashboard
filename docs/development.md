# BytePrism: development guide

Setup, architecture, decisions, performance, deployment and tests. For what the
product is and does, with pictures, see the [README](../README.md).

```powershell
npm install
npx playwright install chromium   # once, for the E2E suite
npm run dev        # http://localhost:5173, with a local database under .data/
npm run test       # unit + component tests
npm run test:e2e   # end-to-end journeys (Playwright)
npm run typecheck
npm run verify     # the full gate: typecheck, lint, tests, E2E
npm run build      # type-check, then production build into dist/
npm run build:icons # regenerate the trimmed icon stylesheet after adding an icon
npm run capture:docs    # retake the README screenshots (in-memory database, no AI model)
npm run build:overview  # rebuild docs/overview.html from the README
```

Node 20.19+ or 22.12+ (Vite 8). Commands shown for PowerShell; identical on bash.

### Working with AI agents

This repository is set up for AI-assisted development. Before your first change —
human or agent — read [CLAUDE.md](../CLAUDE.md): it holds the architecture rules,
conventions, and the one mandate that is enforced mechanically (tests ship with
the change).

Seven role subagents live in `.claude/agents/` — product-manager, architect,
tech-lead, ux-designer, qa-engineer, test-engineer, security-reviewer — each
backed by a playbook in [docs/playbooks/](playbooks/). Slash commands in
`.claude/commands/` chain them: `/feature`, `/bugfix`, `/review`, `/adr`,
`/test-gap`.

A `Stop` hook (`.claude/hooks/require-tests.mjs`) refuses to end a Claude Code
turn when files under `src/` or `api/` changed with no accompanying test. See
[docs/adr/0001](adr/0001-ai-agent-workflow.md) for why, and
[docs/](README.md) for the full map.

### Documentation

- [Architecture](architecture.md): the system with diagrams and screenshots,
  and a proposed (not built) production design.
- [How AI works](how-ai-works.md): the assistant in plain English, and what
  is sent to a model.

---

## What it is trying to prove

Two claims. Every decision below serves one of them.

**1. It should be faster to ask for a panel than to configure one.** Grafana's
add-panel flow is a visualization picker, then a datasource-specific query
editor with Builder/Code modes, then a nested options tree. Here you type a
sentence; the form is the fallback for precision rather than the only route.

**2. It should never misrepresent its own data.** A pack-voltage line that goes
flat because a device dropped off the network looks identical to a healthy
battery at rest — and across a fleet of thousands, that difference decides
whether somebody drives to a depot. Staleness is a first-class state, not an
absence.

---

## Feature map

| Brief | Where it is |
| --- | --- |
| 4+ panel types | 19: line, bar, single stat, table, state timeline, gauge, histogram, donut, box plot, heatmap, range bars, uptime strip, health funnel, treemap, calendar, energy bridge, bubble scatter, radar, map — one registry, `shared/charts/registry.ts` |
| Four dashboard layout styles | Orbit, Ledger, Topology, Board — same panels and data, switchable from the sidebar, each with its own computed chrome and its own accent colour (`features/dashboards/views/`); see [docs/ui-revamp-plan.md](ui-revamp-plan.md) |
| Add / edit / delete / drag / resize, in every style | Panel menu, side-sheet editor, custom grid on dnd-kit; "remove from this view" and delete are distinct, both reversible |
| Layout survives refresh | Saved to the signed-in account, schema-versioned with migrations — one layout per panel per view style |
| Time range + filter driving all panels | Scope bar: fleet, device, region, range — all URL-encoded |
| Natural-language panel creation | Ask bar opens a side chat: preview, refine by follow-up, then Add; what could not be applied is always listed. It also moves the dashboard ("last 7 days", "open Truck Operations") and deletes panels on confirmation, each with Undo. A full view keeps the last 50 conversations |
| Questions about the data | "Which scooters have the hottest battery?" is answered in the chat, with the devices behind it, the scope and time it was asked, and how many silent devices were left out. Every figure is computed by the app, and an old answer recomputes to the same figures |
| Loading / empty / error states | Six states, including three distinct empties and stale |
| Modern look, own style, light + dark | Token file, both themes selected not flipped |
| Responsive, keyboard friendly | 12/4-column reflow, full keyboard grid, Ctrl-K palette |
| *AI summary / anomaly highlighting* | "Investigate" on every panel explains it in the chat, where it can be questioned further; outliers ringed on the chart |
| *Simulated live updates* | One shared ticker, every 30 seconds, paused while the tab is hidden |
| *Alert thresholds* | Per-panel or inherited from the stream catalog |
| *Smooth at 20+ panels* | 24-panel stress dashboard + an in-app perf readout |

---

## Architecture

The code is organised feature-first: a thin app composition layer, features that
own their own slice end-to-end (split into `data` / `domain` / `pages`), and a
`shared` layer for genuinely reusable UI and infrastructure. A feature keeps its
models and behaviour to itself; contracts that several features read — the
`PanelSpec` schema, the `QueryResult` union — live where they are shared.

```
src/
  app/            routing + auth guard, app shell (react-router), command
                  palette, app-wide UI state (theme, demo faults), composition root
  features/
    auth/
      data/       authStore — who is signed in; the session is an HttpOnly cookie
      pages/      LoginPage and ChoosePasswordPage (full-screen, outside the app
                  shell), UsersPage (admin), SessionDialog
    dashboards/
      data/       dashboardsStore — saved to the account, schema migrations
      domain/     panelSpec (the schema contract, `layouts` — one box per view
                  style), gridEngine (pure layout maths), topologyGraph,
                  orbitChrome/ledgerChrome (pure chrome logic, no React)
      pages/      DashboardPage, PanelGrid, PanelShell, PanelEditor, Panel
                  (dispatch through shared/charts/registry.ts)
      views/      OrbitView/LedgerView/TopologyView/BoardView — the four
                  layout styles, each its own chrome above the same PanelGrid
    scope/
      pages/      ScopeBar (searchable device picker), DeviceContextBar
      useUrlSync  reflect the scope into the URL
                  (the scope store itself is in shared/scope: dashboards and
                  the ask bar both read it, so it belongs to neither)
    ai/
      data/       providers, repair, recorded fixtures, assistantStore and its
                  saved conversations (their own document)
      domain/     the model contract (intent.ts), reading a request,
                  follow-ups, answers, the conversation (pure)
      pages/      AskBar (first message), AssistantDock (the side chat). It is
                  handed callbacks by dashboards/pages/AssistantHost and never
                  touches the dashboard store
  shared/
    charts/       registry.ts (the chart-kind vocabulary, 19 types),
                  types/ (one Body component per chart kind), UplotChart
    query/        types (the contract), queryClient, useQuery,
    storage/      workspace: the signed-in user’s saved documents
    catalog/      registries filled from /api/catalog
    analytics/     stats, narrate — shared by the assistant's answers and by
                  Orbit/Ledger's chrome, so a figure can't disagree between them
    design/        tokens.css, contrast.ts (WCAG maths used by contrast.test.ts)
    time.ts  perf.ts
api/              catalog, query, auth, workspace and health (Node functions)
  _lib/engine/    generator, aggregation and LTTB: the query engine
  assistant.ts    Vercel edge function; the API key lives here, never in the bundle
  _lib/           assistant.ts (origin, limits, prompt, reading the reply),
                  providers.ts (OpenRouter and Anthropic), devServer.ts (serves
                  the endpoint under `npm run dev`)
.github/workflows/ci.yml   runs `npm run verify` on every pull request
db/               starting data and the local database
vercel.json     rewrites every app route to index.html (see Deploying)
```

Feature pages read from their stores and call `useQuery`; they never import a
transport. The query client is the single data seam, composed in
`app/dependencies.ts`; it replaced a Web Worker without the features changing
([ADR 0009](adr/0009-backend-on-vercel-and-postgres.md)).

Sign-in is by email and password, checked by the server. Only an admin creates
accounts, on the Users screen; a new or reset account gets a temporary password
that must be replaced at first sign-in. A one-tap private demo workspace needs no
account: its session lasts up to two hours, and its data is deleted after seven days.

A new database starts with one admin, `admin@byteprism.com`, whose first password
is `admin`. Change it before the app is online.

### PanelSpec — the single contract

One Zod schema serves the editor, the saved dashboards, the query layer and the assistant.
A model never writes this object: it names an intent, and the app checks the names
and builds the panel.

```ts
{ id, title, viz,
  query: { stream, field, extraFields, scope, groupBy, cohort, aggregation },
  options: { unit, decimals, thresholds, useCatalogThresholds, map },
  layouts: { orbit, ledger, topology, board },  // { x, y, w, h } or null
  meta: { createdBy, prompt, createdAt } }
```

It lives in `features/dashboards/domain/panelSpec.ts`. Because `meta.prompt` is
persisted, every AI-created panel can show the sentence that produced it and be
edited by hand afterwards. AI output is a starting point, never a black box.

### Determinism

No `Math.random()` in the data layer. A reading is a pure function of
`(device, stream, field, timestamp)`, so any window can be queried directly, the
same window always returns the same numbers, and a reported bug is reproducible.
Telemetry is never persisted — only dashboards and conversations are.

### Six states, not three

```ts
type QueryResult =
  | { status: "loading" }
  | { status: "ok"; series; rows; freshness; tookMs }
  | { status: "empty"; reason: "no-devices" | "no-data-in-range" | "never-reported" }
  | { status: "error"; error; retry }
```

A discriminated union (`shared/query/types.ts`), so a panel cannot forget a
state — the type checker will not allow it. The sixth is **stale**: data arrived,
but older than the stream's cadence allows, so it is drawn desaturated and dashed
with its age. Grafana draws that case as a healthy flat line. The "stale" badge is
never dropped to save room: on a narrow panel it moves below the title and
shortens to "stale · 12m ago".

Grafana also shows "No data" for all three empties. They need different words
and different actions:

| Reason | What happened | What the panel offers |
| --- | --- | --- |
| `no-devices` | Filters excluded everything | Clear filters |
| `no-data-in-range` | Devices in scope, silent here | Widen the range |
| `never-reported` | This stream never arrived | Check the device |

### Fleet and device scope

A dashboard carries a scope, and the same spec is read against it: under fleet
scope `aggregation` is required, under device scope it is ignored. Clicking a
device in the table re-reads the whole dashboard for that device. One dashboard
definition, two reading levels, drill-down for free.

### The AI pipeline

```
message → certain already? ─ yes ─────────────────────────────┐
              │ no                                           │
              ├→ model (if a key is set) → one intent ───────┤→ app checks names,
              └→ built-in matching (no key, or a failure) ───┘  queries, replies
```

- **The model only says what is wanted.** `/api/assistant` returns one intent
  from a closed list. The app looks up everything it names and computes every
  figure.
- **Built-in matching** is recorded answers, then a local grammar. The assistant
  works with no key, no network and no quota.
- **Repairs are shown, not absorbed.** `battery.cell temp max` becomes a chip
  reading *Read "cell temp max" as battery.cell_temp_max_c*.
- **Only a request for a new panel makes one.** "hello" and "delete the speed
  panel" get an answer in words, and a weak match gets a question. Parts a panel
  cannot honour ("from Delhi", "yesterday") are listed as not applied.
- **Ambiguity produces a question.** "show me temperature" matches three fields,
  so it returns chips rather than picking one. Choosing one keeps the rest of
  the request. Try the brief's own example,
  "show CPU usage" — this fleet has no CPU, and the honest answer is to ask.
- A new panel goes through the *same* validation (`draftToResult`) whether a
  model or built-in matching read the request.

### Narration: computed numbers, computed words

The server computes readings and the app computes trend, min/max, variance, z-score outliers, threshold
crossings and stale counts, and `shared/analytics/narrate.ts` writes the sentence
from them. No model is involved, so a figure in a summary cannot be hallucinated. The same computed stats drive the rings on the
chart and the screen-reader description, so the visual flag, the sentence and
the alt text can never disagree.

### Keyboard and accessibility

| Action | Keys |
| --- | --- |
| Focus panels | `Tab` |
| Lift / drop a panel | `Space` |
| Move a lifted panel | arrows |
| Resize a lifted panel | `Shift` + arrows |
| Cancel a lift | `Escape` |
| Command palette | `Ctrl`/`Cmd` + `K` |

Moves and resizes are announced through a live region. This keyboard path is the
entire justification for writing the grid engine instead of using
react-grid-layout, which has no equivalent.

---

## Key decisions

**uPlot plus hand-rolled SVG, not ECharts or Recharts.** uPlot renders to canvas
in ~45 KB and updates via `setData` without remounting. Everything else — stat,
gauge, bar, table, state timeline, histogram — is SVG, where at these point
counts the cost is nothing and the control is total.

**A custom grid on dnd-kit, not react-grid-layout.** Bought a real keyboard and
screen-reader story; cost a day of collision and compaction maths, which is
unit-tested in `features/dashboards/domain/gridEngine.test.ts`.

**Aggregation at output resolution.** 1,200 devices over 6 hours is 400 buckets,
not 2,160 timestamps per device. Silent devices contribute nothing and are
counted separately.

**LTTB, not decimation.** Taking every Nth point deletes thermal spikes — a
correctness bug dressed as a performance win. There is a test for exactly this.

**A typed query client over HTTP.** Promise, `AbortSignal`, up to six requests at
a time, injected latency and fault rate. The abort matters: without it two quick filter changes can let
the first response land after the second and paint data that does not match the
controls. A failed refresh keeps the last data and says when it is from.

**Page changes are not React transitions.** React lets any other update go before
a transition, and a board still loading has a steady supply, so a link could change
the address and leave the dashboard on screen: for over 40 seconds on a slowed
browser. `BrowserRouter` therefore has `useTransitions={false}` (`src/app/App.tsx`),
and `e2e/navigation.spec.ts` checks it.

**Documents, not tables, for saved work.** The dashboards schema and its
migrations already exist; the server stores one document per user with a
revision, so a second tab cannot silently overwrite the first.

---

## Performance

| Metric | Target | Status |
| --- | --- | --- |
| Initial bundle, gzipped | ≤ 250 KB | **~177 KB** (19 chart types, 4 view styles with their own accent palettes) |
| Frame time p95, 24 panels | ≤ 16.7 ms | **not met** — re-measured during P9 at 33–334 ms depending on the sample window, on Board (unmodified by the view-styles work) as much as on the other three. A real finding, not swept under the carpet: fixing it is a dedicated perf pass, out of scope for the chrome P6–P9 added |
| Query round trip p95 | ≤ 50 ms | measured in-app |

How the budget is met: the server owns generation and downsampling; one shared
`requestAnimationFrame` drives every live panel rather than one timer each;
uPlot instances are reused through `setData`; panels subscribe to their own
store slices so one filter change does not re-render twenty-three unrelated
panels.

Load the stress dashboard from the command palette and read the footer. The
numbers shown are this session's, measured on your machine — not a claim copied
from a README.

---

## Deploying to Vercel

The app is a static single-page app plus six functions in `api/`, with a Neon
Postgres database. All of it fits the free plans of Vercel and Neon.

**Database, once:**

1. Create a free project at neon.com and copy its pooled connection string.
2. In Vercel, add it as the `DATABASE_URL` environment variable, and set the
   function region to the one nearest the database.
3. Put the same line in your local `.env.local`, then run `npm run db:setup`.
4. Deploy, and open `/api/health` to check the database answers.

**A database for development.** In the Neon console, create a branch from the
main one and put its connection string in `.env.local`; keep the main branch's
string for Vercel only.

**Schema changes** are numbered migrations in `api/_lib/schema.ts`.
`npm run db:setup` applies the ones not yet run; never edit an applied one.
Changed or deleted catalog rows are kept in `catalog_history`.

To reset a forgotten password: `npm run db:reset-password -- <email>`.

- **Routing.** The app uses clean URLs (`/login`, `/dashboards`), so a refresh
  asks the host for a path that is not a file. `vercel.json` rewrites every
  route except `/api/*` and `/assets/*` to `index.html`; without it a refresh
  is a 404. `src/app/deploy.test.ts` guards this.
- **Asset paths.** `vite.config.ts` sets `base: '/'`, so scripts still load
  from a nested path such as `/a/b`.
- **AI endpoint (optional).** Without a key the assistant uses its
  built-in matching, and no model is called. To use a real model, set
  one key as an environment variable (Vercel: Project, Settings, Environment
  Variables; locally: a `.env.local` file, copied from `.env.example`, which git
  ignores):
  - `OPENROUTER_API_KEY` uses OpenRouter, which has free models. The default
    model is `openrouter/free`, which picks an available free model. If this is
    set it is used first.
  - `ANTHROPIC_API_KEY` uses Anthropic when there is no OpenRouter key.
  - `NL_PANEL_PROVIDER` (`openrouter` or `anthropic`) forces one when both keys
    exist; `NL_PANEL_MODEL` overrides the model.

  Keep the key off any account that has a payment method if the aim is no cost:
  the free tier then simply runs out, instead of billing. Under `npm run dev` the
  same handler is served by a dev-only Vite plugin (`api/_lib/devServer.ts`), so
  restart the dev server after changing `.env.local`. The endpoint accepts only
  same-site browser calls and bodies under 16 kB, builds the catalog itself,
  times out the upstream call, and returns one of a few known intents. If the
  call fails for any reason, built-in matching answers and the reply says so.
- **What a model is sent.** The last eight messages, the current panel's setup,
  the panel titles, the project and the time range. Readings are not sent, and
  device ids are taken out of messages and titles first, in the browser and again
  in the endpoint. The chat says this whenever a model is set up. The model only
  picks what to do: the app computes every figure, and a saved panel changes only
  on a click. `src/features/ai/data/model.test.ts` checks the real request.
- **Real rate limiting.** The in-code limit (20 a minute per IP, 400 a day) lives
  in one function instance's memory, so a cold start resets it. For a cap that
  holds, add a rule in the Vercel dashboard: *Firewall → Rate Limiting*, path
  `/api/assistant`, free plan. No code change.
- **CI.** `.github/workflows/ci.yml` runs `npm run verify` on every pull request
  and push to `master` on GitHub's free runners.

---

## Tests and checks

- `npm test` runs the unit and component suite once.
- `npm run test:watch` runs Vitest in watch mode.
- `npm run typecheck` runs the TypeScript project build with no emit.
- `npm run build` runs the TypeScript build and the Vite production build.
- `npm run lint` runs Oxlint.

Each test defends something that could actually break. A sample of what lives
beside the code it covers:

```
gridEngine      collision, cascade, compaction, clamping, slot finding, reflow
lttb            point count, endpoints, ordering, spike preservation
generator       determinism, range bounds, silence cutoff, aggregation sanity
repair          edit distance, snapping, stream correction, refusal, ambiguity
providers       draft validation, bogus viz fallback, clarification passthrough
migrate         older saved dashboards upgrade and stay schema-valid
stats / narrate every number in a narration comes from the data, not the model
registry        every chart type renders live + stale data without throwing
topologyGraph   deterministic grouping, tidy-tree layout, health-level ranking
orbitChrome /
ledgerChrome    headline/root-cause wording, worst-signal ranking — pure, no React
contrast        every token pair the chrome draws clears WCAG, both themes
```

---

## Known gaps

- The Map panel shows India only, on bundled outlines: no streets or place
  names, no geofences, no heatmap layer (ADR 0005). Outlines are credited to
  DataMeet (CC BY 4.0) and rebuilt with `scripts/build-india-outline.mjs`.
- Only Bengaluru scooters follow streets; Delhi and Pune ones drift around a
  home point. Their ten loops are adapted from
  [uplink](https://github.com/bytebeamio/uplink) (Apache License 2.0, copy in
  `db/seed/LICENSE-uplink.txt`) with `scripts/build-city-loops.mjs`. The roads
  appear to come from OpenStreetMap (© OpenStreetMap contributors). Position,
  speed, status and drive mode agree with each other; motor and trip readings
  are still generated separately.
- A model is used only once `OPENROUTER_API_KEY` or `ANTHROPIC_API_KEY` is set on
  the host; without one the demo uses built-in matching. The rate limit is per
  function instance, so for a real cap add a Vercel Firewall rule (see
  Deploying).
- "Silent" counts can differ between places: a device is stale after three missed
  reports of the stream being shown, so a heartbeat count and a battery panel do
  not agree.
- Heatmap and range bars draw no limit lines. On a bubble scatter only the X
  reading has them: a panel's thresholds belong to its first field.
- Perf numbers are instrumented and displayed, but no CI budget gate — and the
  frame p95 budget itself is not currently met at 24 panels (see Performance,
  above); this predates and is independent of the four view styles.
- The ask bar is not repositioned inline for Topology, and Topology's graph
  edges show structure only, no live traffic — both the mock's design, left
  out rather than faked with a number that isn't real.
- Each view style has its own accent colour (`features/dashboards/views/viewPalettes.css`,
  docs/ui-revamp-plan.md §10) — only the brand/primary-data colour varies per
  style; every status colour (ok/warn/crit/stale) and the rest of the
  categorical series stay the one shared, contrast-checked set, so a breach
  reads the same everywhere.
