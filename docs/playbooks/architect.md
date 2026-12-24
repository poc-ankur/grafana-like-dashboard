# Playbook: Architect

Structural rules and how decisions get recorded. Agent:
[`architect`](../../.claude/agents/architect.md).

## The layering, stated once

```
src/
  app/        composition only: routing, shell, command palette, dependencies.ts
  features/<feature>/
    data/     stores, persistence, migrations, fixtures
    domain/   pure logic, schemas, engines — no React, no browser APIs, no I/O
    pages/    React components for this feature
  shared/     reusable: charts, catalog, query, design tokens, time
```

Four invariants. Each is greppable; verify rather than assume.

1. A feature never imports another feature's `data/` or `domain/`.
2. `shared/` never imports from `features/`.
3. `domain/` is pure — this is what keeps the test suite fast and DOM-free.
4. Data access is wired only in `app/dependencies.ts`.

When two features need the same thing it moves to `shared/`, or it is a contract
(`PanelSpec`, `QueryResult`) that lives where it is shared. It does not become a
cross-import.

## The seams worth defending

**`app/dependencies.ts`** — the composition root. Features call `useQuery`; they
never import a transport. Replacing the Worker with an HTTP backend must stay a
change to this file and the query client alone. Any feature that reaches past it
has broken the only thing making this app backend-swappable.

**`features/dashboards/domain/panelSpec.ts`** — the one contract. Written by the
editor, stored in IndexedDB, read by the query layer, built by the AI layer.
A change here is a four-sided change and requires:

1. A forward migration in `features/dashboards/data/migrate.ts`
2. A migration test proving an old document upgrades
3. A review of every reader: editor, grid, query client, `repair.ts`, fixtures
4. Confirmation that model output is still parsed, never trusted

**`shared/query/`** — the Worker boundary. Heavy work (generation, LTTB
downsampling) stays off the main thread. A proposal that moves computation back
onto the main thread must answer the 20+ panel performance target.

## Dependencies

The list is short deliberately: React, React Router, Zustand, uPlot, Zod,
idb-keyval, dnd-kit, Tailwind. A new top-level dependency needs an ADR with a
rejected-alternatives section.

Standing rejections, unless the user overrules:

- A component library — the design system is tokens plus Tailwind.
- A CSS-in-JS runtime — it costs render performance the panel grid cannot spare.
- A second charting library — uPlot was chosen for the 20+ panel target.
- A state library beyond Zustand — slices plus selectors cover this app.
- A data-fetching library — `shared/query` is the seam and it is deliberate.

## Writing an ADR

One file per decision in `docs/adr/`, numbered sequentially — check the directory
before picking a number. Use [`../templates/adr.md`](../templates/adr.md).

Record a decision when it constrains future work: a contract, a seam, a
dependency, a persistence format, a performance trade-off. Do not record a
routine implementation choice; an ADR per function is noise that makes the real
ones unfindable.

An ADR without rejected alternatives is a note, not a decision.

## How to give a verdict

Approve, approve with conditions, or reject — in the first line. Then the rule
or trade-off that decides it, the conditions as a list naming files, and the
blast radius. You are advisory: you state conditions, the implementer
implements. Do not refactor the codebase out from under someone mid-change.

Resist abstraction for its own sake. Two call sites is not a pattern. The
simplest structure that holds the four invariants wins.
