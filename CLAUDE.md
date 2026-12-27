# CLAUDE.md

Instructions for AI coding agents working in this repository. Read this before
your first edit. Everything here is binding unless the user overrides it in chat.

---

## 1. The project

**BytePrism** — a fleet telemetry dashboard for connected EV fleets. An
opinionated, simplified take on the Grafana model. See [README.md](README.md)
for the product rationale and feature map.

Two claims drive every decision in the codebase. Do not break either:

1. **It should be faster to ask for a panel than to configure one.** The ask bar
   is the primary route to a panel; the form editor is the precision fallback.
2. **It should never misrepresent its own data.** Staleness is a first-class
   state, never an absence. A device that stopped reporting is excluded from
   aggregates and labelled — never drawn as a live flat line.

### Stack

| Area | Choice |
| --- | --- |
| Runtime | Node 20.19+ / 22.12+ |
| Build | Vite 8, TypeScript 7 (strict) |
| UI | React 19, React Router 7 |
| State | Zustand 5 (one store per slice) |
| Charts | uPlot 1.6 (wrapped in `shared/charts/UplotChart.tsx`) |
| Validation | Zod 4 |
| Persistence | Per-user documents via `shared/storage/workspace.ts`, schema-versioned |
| Data | Vercel functions in `api/` over Neon Postgres (PGlite locally); readings computed on the server ([ADR 0009](docs/adr/0009-backend-on-vercel-and-postgres.md)) |
| Styling | Tailwind 4 + CSS custom properties in `shared/design/tokens.css` |
| Lint | oxlint |
| Tests | Vitest 5 (unit + component), Playwright (E2E) |

### Commands

```powershell
npm run dev             # Vite dev server on http://localhost:5173
npm run typecheck       # tsc -b --noEmit
npm run lint            # oxlint
npm run test            # unit + component (Vitest, both projects)
npm run test:unit       # node-env logic tests only
npm run test:component  # jsdom React component tests only
npm run test:e2e        # Playwright (starts the dev server itself)
npm run test:coverage   # Vitest with v8 coverage
npm run verify          # the full gate: typecheck + lint + test + e2e
npm run build           # type-check then production build into dist/
npm run build:icons     # regenerate src/shared/ui/icons.generated.css after adding an icon
```

`npm run verify` is the gate. Anything you hand back should pass it.

---

## 2. Non-negotiables

### 2.1 Tests ship with the change — always

**Every feature and every bug fix lands with tests in the same change.** This is
enforced, not advisory: a `Stop` hook (`.claude/hooks/require-tests.mjs`) refuses
to end a turn when files under `src/` or `api/` changed and no test file changed
with them. Do not work around the hook — write the test.

- **New behaviour** → a test that fails without your change and passes with it.
- **Bug fix** → a regression test reproducing the bug *first*, then the fix.
  The test must fail against the unfixed code. Say so in your report.
- **Refactor with no behaviour change** → existing tests must cover the
  refactored path. If they don't, add coverage before refactoring.

The hook exempts a change whose diff is only comments or blank lines, and it
ignores files that were already modified before the session began. When a change
genuinely needs no test, tell the user and ask them to re-run with
`SKIP_TEST_GATE=1` — the escape is deliberately visible rather than silent.

Which layer:

| What you changed | Test to write | Where |
| --- | --- | --- |
| Pure function, store, schema, reducer, worker logic | Unit (node env) | `*.test.ts` beside the source |
| React component, hook, user interaction | Component (jsdom) | `*.test.tsx` beside the source |
| A full user journey across pages | E2E | `e2e/*.spec.ts` |

Do not reach for E2E when a unit test would prove the same thing. Test the
logic where it lives; reserve Playwright for journeys that cross the whole app.

### 2.2 `PanelSpec` is the one contract

`src/features/dashboards/domain/panelSpec.ts` is the single schema the panel
editor writes, IndexedDB stores, the query layer reads, and the AI layer
builds from a model's intent. Changing it means:

1. A migration in `src/features/dashboards/data/migrate.ts` plus a migration test.
2. Checking every reader (editor, grid, query client, `repair.ts`, fixtures).
3. Never trusting model output — the reply goes through `parseIntent`, and the
   panel built from it through `panelSpecSchema.parse`, always.

### 2.3 Honest data states

Six states exist and all six are reachable: loading, three distinct empties,
error, and stale. When you add a data path, handle all of them. Never let a
stale series render as if it were live.

### 2.4 The composition root

`src/app/dependencies.ts` is the only seam where data access is wired. Features
call `useQuery`; they never import a transport. Keep it that way — it is what
is what let the generator move from a Web Worker to a server without features changing.

---

## 3. Architecture rules

Feature-first. Three layers, and imports only ever point inward or sideways
within a feature:

```
src/
  app/                      composition: routing, shell, palette, DI
  features/<feature>/
    data/                   stores, persistence, migrations, fixtures
    domain/                 pure logic, schemas, engines  (no React, no I/O)
    pages/                  React components for this feature
  shared/                   genuinely reusable: charts, catalog, query, design
  test/                     test setup and factories — not shipped
e2e/                        Playwright specs and the signIn fixture
```

Hard rules:

- **A feature never imports another feature's `data/` or `domain/`.** If two
  features need the same thing, it belongs in `shared/` or it is a contract
  (`PanelSpec`, `QueryResult`) that lives where it is shared. State two features
  both read (the scope: fleet, device, region, range) lives in `shared/`, and a
  feature that needs another to act is handed a callback by the page that owns
  both (the ask bar gets `onAddPanel`; it never imports the dashboard store).
  `src/architecture.test.ts` enforces this, `domain/` purity and the
  no-whole-store-subscription rule on every test run.
- **`domain/` stays pure.** No React, no browser APIs, no I/O. This is what
  makes it unit-testable without jsdom, and most of the test suite lives here.
- **`shared/` never imports from `features/`.** Ever.
- **New top-level dependency?** Ask the architect agent first
  (`/adr`, or the `architect` subagent). The dependency list is short on purpose.

---

## 4. Conventions

- **TypeScript strict.** Enforced by `strict: true` in all three tsconfigs. No `any`. No non-null `!` on values that can genuinely
  be null — narrow instead. Prefer `type` imports (`import type { ... }`).
- **Comments explain *why*, not *what*.** The existing files open with a short
  block comment stating the file's reason for existing — match that style when
  adding a module. Do not narrate the obvious.
- **Styling uses tokens.** Colours come from `shared/design/tokens.css`
  custom properties (`var(--color-accent)`, `text-ink`, `bg-surface`,
  `border-line`). Never hardcode a hex. Both light and dark themes must work —
  they are selected, not flipped.
- **Accessibility is not optional.** Every control has an accessible name, every
  dialog has `role="dialog"` and a label, the grid is keyboard-operable, and the
  skip link works. Component tests should query by role and accessible name
  (`getByRole('button', { name: 'Add panel' })`), not by class or test id.
  Writing tests that way is how the a11y contract stays enforced.
- **Naming.** Components `PascalCase.tsx`, logic `camelCase.ts`, tests
  `<source>.test.ts(x)` beside the source.
- **Performance.** The page must stay smooth at 20+ panels. One shared ticker,
  LTTB downsampling in the worker, selector-scoped Zustand subscriptions. Do not
  subscribe a component to a whole store.

---

## 5. The agent roster

Seven role subagents live in [`.claude/agents/`](.claude/agents/). Each has a
matching playbook in [`docs/playbooks/`](docs/playbooks/) with its checklists and
output format. Invoke them with the Agent tool, or let the slash commands below
orchestrate them.

| Agent | Owns | Call it when |
| --- | --- | --- |
| `product-manager` | Scope, user value, acceptance criteria | Before building anything non-trivial — turns a request into a PRD with testable criteria |
| `architect` | System structure, contracts, dependencies, ADRs | A change crosses features, touches `PanelSpec`, adds a dependency, or affects the data seam |
| `tech-lead` | Decomposition, sequencing, code review, merge readiness | Breaking a PRD into tasks, or reviewing a finished change before handoff |
| `ux-designer` | Interaction, visual system, a11y, copy | Any user-facing surface — new control, state, empty state, or microcopy |
| `qa-engineer` | Test strategy, test plans, edge cases, exploratory findings | Deciding *what* to test and where the risk is, before tests are written |
| `test-engineer` | Writing the actual Vitest / Playwright tests | Tests are needed — including when the Stop hook blocks a turn |
| `security-reviewer` | Auth flow, input handling, dependency risk, the `api/` surface | Touching auth, the NL endpoint, user input rendering, or dependencies |

Rules of engagement:

- The QA and test-engineer agents are distinct on purpose: QA decides what
  matters, test-engineer writes it. Do not skip QA on a risky change.
- `architect` and `security-reviewer` are advisory — they report, they do not
  refactor the codebase out from under you.
- Any agent that touches `src/` is bound by §2.1 like you are.

---

## 6. Workflows

Slash commands in [`.claude/commands/`](.claude/commands/) script the
multi-role flows so a developer types one line:

| Command | Does |
| --- | --- |
| `/feature <description>` | PM scopes → architect reviews structure → UX specs the surface → implement → tests → tech-lead review |
| `/bugfix <description>` | Reproduce → failing regression test → fix → verify → check for siblings of the same bug |
| `/review` | Tech-lead + QA + security review of the current diff against the definition of done |
| `/adr <decision>` | Architect writes an ADR into `docs/adr/` |
| `/test-gap` | QA finds untested behaviour, test-engineer fills the gaps |

Templates the agents fill in live in [`docs/templates/`](docs/templates/).

---

## 7. Definition of done

A change is done when all of these hold — not before. The full list with
rationale is in [`docs/templates/definition-of-done.md`](docs/templates/definition-of-done.md).

- [ ] `npm run verify` passes
- [ ] Tests accompany the change, at the right layer, and would fail without it
- [ ] All relevant data states handled (loading / empty / error / stale)
- [ ] Keyboard reachable, accessible names present, both themes checked
- [ ] No new dependency without an ADR
- [ ] Comments explain why; no dead code, no stray console logs
- [ ] `PanelSpec` changes carry a migration and a migration test

---

## 8. What not to do

- Do not add a database, auth provider, third-party service or endpoint beyond
  what `api/` already has without an ADR
  ([0006](docs/adr/0006-assistant-conversation.md),
  [0009](docs/adr/0009-backend-on-vercel-and-postgres.md)). Running cost stays zero.
- Imports reachable from `api/` carry explicit `.js` extensions; Vercel's Node
  runtime needs them and `api/imports.test.ts` checks.
- Do not introduce a component library or a CSS-in-JS runtime. Tailwind + tokens.
- Do not replace uPlot. It was chosen for the 20+ panel performance target.
- Do not weaken, disable, or route around the test-enforcement hook.
- Do not commit or push unless the user asks.
