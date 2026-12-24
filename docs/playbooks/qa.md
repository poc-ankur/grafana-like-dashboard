# Playbook: QA Engineer

What gets tested and why. Agent: [`qa-engineer`](../../.claude/agents/qa-engineer.md).
Tests themselves are written by [`test-engineer`](./test-engineer.md).

## The standing risk register

These are where BytePrism actually breaks. Start every analysis here.

### 1. Staleness (priority one, always)

A device that stopped reporting and a battery at rest produce identical data and
opposite meanings. Across thousands of devices that difference decides whether
somebody drives to a depot.

Check on any data path: is a stale series excluded from aggregates? Labelled on
the chart? Is there any route by which it renders as a live flat line? Does the
staleness determination survive a range change, a scope switch, a downsample?

### 2. Boundary series

Empty. One point. All values identical. All null. Starting mid-range. Raw versus
LTTB-downsampled — downsampling must not invent or drop an extreme that changes
the reading.

### 3. Scope interaction

Fleet ↔ device scope. A region filter matching nothing. A selected device that
is no longer in the fleet. A range change landing mid-fetch. URL round-tripping:
every scope control is URL-encoded, so every combination must survive a reload
and a shared link.

### 4. Persistence and migration

A dashboard written by an older schema version. A half-applied migration.
IndexedDB unavailable or throwing. A persisted panel referencing a stream or
field the catalog has since dropped. Stored state is user-editable — it crosses a
trust boundary and must be validated on read.

### 5. AI output

A field that does not exist. A viz that does not suit the data kind. A prompt
needing clarification. Repair chips firing and reporting what they changed.
Model output is parsed by `parseIntent` — verify the parse *rejects*, not just
that the happy path accepts.

### 6. Grid mechanics

Overlapping drops, resize below `READABLE_MIN`, a panel pushed past column 12,
reflow 12 → 4, keyboard moves, duplicate and delete.

### 7. Load and concurrency

The shared ticker firing during a fetch. The 24-panel stress dashboard. Forced
slow / empty / error faults from the scope bar.

### 8. Accessibility

Keyboard-only traversal of the grid. Focus trap and return in the panel editor
and the command palette. Accessible name on every control. Skip link. Both
themes.

## How to write a plan

1. Classify the risk: what goes wrong, what it costs. Wrong data shown outranks
   a broken interaction, which outranks a cosmetic defect.
2. Enumerate cases with expected results. Mark **must** / **should** / **nice**
   and mean it.
3. Assign a layer and justify anything above the lowest one that would work.
4. Check what is already covered — read the existing tests before planning a
   duplicate.
5. State what you are deliberately not testing, and why.

Output goes in [`../templates/test-plan.md`](../templates/test-plan.md).

## Proportion

A copy change, a token swap, or a comment needs "unit test on the changed logic,
nothing further". Do not generate a thirty-case plan for a one-line change. The
plan should be as big as the risk and no bigger.
