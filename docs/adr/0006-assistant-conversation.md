# ADR 0006: A conversational assistant with one endpoint and app-computed answers

- **Status:** accepted
- **Date:** 2026-12-24
- **Deciders:** product owner (approved in chat), from `docs/ai-assistant-plan.md`

## Context

The ask bar reads each sentence alone and turns nearly all of them into panels:
"hello" added a Longitude chart and "delete the speed panel" added another Speed
panel. The approved plan replaces it with a side chat that can build and refine
panels, answer questions, and control the dashboard. That needs three things the
architecture does not have: a model call that carries a conversation, stored
conversations, and a way for the AI feature to act on a dashboard it may not
import. CLAUDE.md section 8 also says not to add a backend or a network call.

## Decision

1. **One endpoint, replaced and not added.** `api/assistant.ts` takes over from
   `api/nl-panel.ts` with the same origin check, size caps, rate limits and
   sanitising. This is an agreed exception to section 8 for that one endpoint.
   With no key it answers 503 and the built-in interpreter is used.
2. **The model picks an intent and nothing else.** Its reply is parsed against a
   closed Zod schema. The app runs the query, computes every figure, writes the
   answer and applies the change.
3. **Readings and device IDs are not sent by the app.** It sends recent
   messages, panel setup, panel titles, project and range. A selected device is
   sent as "a device is selected".
4. **The page hands the assistant its powers.** Preview, add, update, delete,
   restore and open are callbacks from `DashboardPage`, extending `onAddPanel`.
   The AI feature never imports the dashboard store.
5. **Conversations live in IndexedDB** under their own key and schema version,
   at most 50. They store questions and time windows, not readings, and figures
   are recomputed when a conversation is reopened.
6. **Saved panels change only on a click.** Reversible scope changes apply at
   once and offer Undo.

## Consequences

**Accepted costs**
- Two interpreters, model and built-in, must produce the same intents.
- More text reaches the model provider than the single prompt sent before.
- Recomputing old answers costs queries, and the query client runs one at a time.

**Gains**
- A wrong model reply can choose the wrong action, but cannot invent a figure or
  change a saved panel by itself.
- The assistant works without a key.

**What the model is not asked**
- A message whose meaning is certain (undo, a time range, a named dashboard, an
  exact built-in question, deleting a named panel) is handled without the model:
  faster, and nothing leaves the browser.
- Text the model writes is not shown as a statement. Questions back use the app's
  wording, and a panel title with a number the user did not type is dropped.

**Blast radius**
- `src/features/ai/`, `api/`, `DashboardPage`, `Panel`, the dashboard store
  (restore), README's AI and privacy text. `PanelSpec` does not change.

## Alternatives rejected

| Alternative | Why it lost |
| --- | --- |
| Floating chat box | Covers the charts being discussed |
| A page of its own | Takes the user away from the dashboard |
| Send computed figures to the model for phrasing | More fleet data leaves the browser, and wording needs checking |
| Built-in matching only | Cannot follow free phrasing |
| Import the dashboard store from the AI feature | Breaks the feature boundary |

## Revisit when

Real accounts exist (conversations then need an owner), or answers need model
phrasing badly enough to reconsider what is sent.
