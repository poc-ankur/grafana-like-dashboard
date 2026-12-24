# AI experience: review and execution plan

> Status: **approved; all phases done; a real model has not been tried yet, because no key was set** · 2026-12-24 · Branch reviewed: `enhance-ai-experience`

The ask bar becomes a conversation: a chat docked beside the dashboard that can
build panels, refine them, answer questions about the data, and control the
dashboard. This document holds the review, the design, and the order of work.

## 1. Decisions already made

| Topic | Decision |
| --- | --- |
| Surface | Docked side chat. Charts reflow beside it. It expands to a full view. |
| Abilities | Create and refine panels, ask about the data, control the dashboard, investigate a panel |
| Engine | A real model when a key is set, a smaller built-in conversation when not |
| Applying | A live preview appears in the chat. The dashboard changes only on **Add** or **Update**. |
| Ask bar | Stays as the entry point. Enter opens the chat with the message sent. |
| History | Saved in this browser, many conversations, reopened from a list in the full view |
| Confirmation | Range, project, device, dashboard and view changes happen at once with Undo. Changing or deleting a saved panel waits for a click. |
| Data sharing | The model gets recent messages, panel setup and scope. The app sends no readings and no device IDs, and writes every figure itself. |

## 2. Review of the current AI experience

Checked in the code and in the running app. Fourteen prompts were run through
`parsePrompt` on Metro Delivery 2W. No model key was set, so `/api/nl-panel`
returned 503 and every answer came from the saved examples or the phrase
matcher. Model behaviour was **not** tested.

### What already works and must survive

- The assistant asks when a request is ambiguous ("show temperature").
- It says what it corrected instead of hiding it.
- Model output is always validated against the real list of readings.
- Figures in Explain are computed, never written by a model.
- AI-made panels are marked and keep their prompt.

### Findings

**P0: the answer is wrong, or part of the request is lost**

| # | Finding | Evidence | Fix |
| --- | --- | --- | --- |
| 1 | Anything typed becomes a panel. | "hello" → Longitude. "undo that" → Latitude. "what can you do?" → Low battery alert. "delete the speed panel" → *adds* a Speed panel. `localProvider` takes the best-ranked field however poor its score. | Work out what is being asked first. Set a minimum match score. Below it, say so and offer choices. |
| 2 | There is no memory, so follow-ups fail. | "make it a bar chart" → State of charge. "now split that by region" → Low battery alert. | Conversation with a current subject (§3.4). |
| 3 | Questions get an unrelated chart. | "which devices are overheating?" → a table of battery charge. | Answer in words, with evidence (§3.5). |
| 4 | Parts of a request are dropped silently. | "compare battery temperature and motor temperature" → battery only. "average battery temperature" → the *maximum*. "speed on trucks from Delhi" → no region. | Each part of a request is applied or reported as not applied. |
| 5 | Answering a clarifying question throws the request away. | `chooseClarification` always builds an average line chart, so "max temperature by model as a table" loses all three details. | Keep the request and fill in only the missing reading. |

**P1: trust and control**

| # | Finding | Evidence | Fix |
| --- | --- | --- | --- |
| 6 | Panels are saved before the user sees them. | `addPanel` runs straight away, and the ask bar has no undo. | Preview, then Add. |
| 7 | Asking for one panel can change the time range of the whole dashboard, unannounced. | `run()` calls `setRange`, and the confirmation line does not mention it. | Report it, with Undo. |
| 8 | Clarifying choices include readings this project does not send. | Coolant (diesel) and battery storage are offered on a scooter project. | Filter every choice by project. |
| 9 | Explain is a dead end. | One fixed summary, no follow-up. It also posts to `/api/narrate`, which does not exist, on every click. | Investigate opens the chat about that panel. Remove the dead request. |
| 10 | Screen readers are not told about results. | The ask bar has no live region. | An announced message log. |

**P2: discovery and polish**

| # | Finding | Fix |
| --- | --- | --- |
| 11 | The suggestions are the same for every project and dashboard. | Build them from what the project sends and what is on screen. |
| 12 | The bar scrolls away, and nothing says it can do more than add panels. | Ask button in the sticky toolbar, new placeholder, short welcome. |
| 13 | Labels describe the machinery: "asked instead of guessing · recorded". | Plain labels (§3.7). |
| 14 | A request cannot be cancelled, although the code beneath supports it. | Stop button. |
| 15 | Explain is hidden until hover. | Add Investigate to the panel's expanded view too. |

## 3. Design

### 3.1 Layout

```
Docked (page at least 1180px wide)
+----+--------------------------------+----------------------+
|rail| National Freight               | Battery temps  + [] x|
|    | [scope bar .........] [Ask]    |----------------------|
|    | +----------+ +----------+      | You: battery temp    |
|    | | chart    | | chart    |      | Here is a preview.   |
|    | +----------+ +----------+      | +------------------+ |
|    | +---------------------+        | | live chart       | |
|    | | chart               |        | +------------------+ |
|    | +---------------------+        | Max · all devices·6h |
|    |                                | (Add to dashboard)   |
|    |                                | By model · Bar chart |
|    |                                |----------------------|
|    |                                | About: Battery temp x|
|    |                                | [Ask or refine.... >]|
+----+--------------------------------+----------------------+

Full view (expanded, or any narrower page)
+----+-----------------+-------------------------------------+
|rail| + New           | conversation, 760px column          |
|    | Today           | larger previews                     |
|    |  Battery temps  |                                     |
|    | Yesterday       |                                     |
|    |  OTA failures   | [Ask or refine....               >] |
+----+-----------------+-------------------------------------+
```

- **Dock:** 380px on the right, the same side as the panel editor (360px).
- **1180px is not arbitrary.** The grid stacks panels and turns off dragging
  below 640px of its own width. The dock, the icon rail and the page padding
  leave about 680px at 1180. While the dock is open below 1600px, the sidebar
  shows as its icon rail, without changing the saved preference.
- **Narrower than 1180px:** the chat covers the page, and closes after Add so
  the new panel can be seen. On phones the
  history list becomes a screen of its own.
- **Editor and chat share the right side.** Opening the editor covers the chat.
  Closing it brings the chat back with its draft text intact.
- **Full view is a state of the dashboard page, not a new route.** The grid is
  unmounted while it shows, so hidden panels do not keep querying.

### 3.2 Ways in

| Entry | Result |
| --- | --- |
| Ask bar, Enter | Opens the chat and sends the message |
| **Ask** button in the sticky toolbar | Opens the chat, cursor in the message box |
| **New panel** button | Opens the chat with panel suggestions |
| **Investigate** on a panel (replaces Explain) | Opens the chat about that panel, with the summary as the first reply |
| `Ctrl`+`K`, "Ask the assistant" | Same as Ask |

While the chat is open the ask bar is hidden, so there is never a second place
to type.

### 3.3 Reply types

| Reply | Contains | Actions |
| --- | --- | --- |
| Panel preview | Live chart, one line saying how the request was read, anything corrected or not applied | Add to dashboard, Edit details, refinement chips |
| Change to a saved panel | Preview of the result and the list of changes ("Line → Bar") | Update panel, Add as new, Cancel |
| Answer | One or two sentences, the devices or figures behind them, how many devices were left out | Show as panel, follow-up chips |
| Done | "Time range changed to 24 hours" | Undo |
| Delete | Names the panel | Delete panel, Keep it |
| Question | The choices, limited to this project | One button per choice, or type an answer |
| Cannot do | What was not understood, and the closest things that can be done | Suggestion chips |

### 3.4 Follow-ups

- The **subject** is the panel most recently previewed, added or investigated.
  It shows above the message box as "About: Battery temperature", with a clear
  button.
- A follow-up changes only what it names. "Make it a bar chart" keeps the
  reading, aggregation, grouping and cohort.
- With no subject, "make it a bar chart" asks "Which panel?" and lists some.
- A panel named by title becomes the subject. If two match, the chat asks.
- Refining an unsaved preview adds a new preview, and older ones collapse to one
  line with **Restore**. That makes every step reversible.

### 3.5 Honest answers

These extend the product's second claim into the chat.

- Every answer names its scope and window: "Metro Delivery 2W, last 6 hours".
- Silent devices are excluded and counted: "11 of 1,200 devices are not
  reporting and are left out."
- "Overheating" means at or above the limit in the catalog, and the answer
  states that limit. A reading with no limit gets "no limit is set for this
  reading" and a list of the highest devices.
- "Why" questions get what the data shows, such as when it started and which
  group is worst. The reply does not claim a cause.
- All six data states apply to previews and answers. An empty result says which
  kind of empty it is, and is never written as "zero".
- **History stores the question and its time window, not the readings.** Data is
  deterministic, so reopening a conversation recomputes the same figures. Old
  replies are labelled "As of 14:05" and never look live.

### 3.6 Accessibility contract

These names are what the tests will query.

| Control | Role | Accessible name | State |
| --- | --- | --- | --- |
| Dock | `complementary` | Assistant | |
| Messages | `log` | Conversation | `aria-busy` while working |
| Message box | `textbox` | Message | |
| Send / Stop | `button` | Send message / Stop | disabled when empty |
| Subject clear | `button` | Stop talking about {title} | |
| Add | `button` | Add {title} to dashboard | |
| Expand | `button` | Expand assistant | `aria-expanded` |
| Close | `button` | Close assistant | |
| History | `navigation` | Conversations | `aria-current` on the open one |

- Enter sends, Shift+Enter adds a line. The Enter that completes an IME word
  does not send.
- Escape stops a running request, otherwise closes the chat. Focus returns to
  whatever opened it.
- Focus stays in the message box after a reply. After Add, the page scrolls to
  the panel (the existing `arriveAt`) without taking focus.
- The log announces the text of each reply, not the chart's contents.
- New replies scroll into view only if the reader is already at the bottom.
  Otherwise a "New reply" button appears.
- Buttons are 36px high at least, 44px for the message box and on touch. Reduced
  motion is respected. Both themes and all four view accents are checked.

### 3.7 Copy

| Where | Text |
| --- | --- |
| Ask bar placeholder | Ask about your fleet or describe a panel |
| Message box, no subject | Ask a question or describe a panel |
| Message box, with subject | Refine this panel or ask about it |
| Welcome | Ask about this dashboard, or describe a panel and refine it here. Nothing is added until you choose Add. |
| Working | Reading your request / Fetching readings |
| Not understood | I couldn't match "{text}" to a reading or an action. Try one of these. |
| Part not applied | Not applied: {part}. {reason} |
| Answered without a model | Answered by built-in matching |
| Model failed, fallback used | The AI model didn't respond, so this uses built-in matching. |
| Stopped | Stopped. Nothing was changed. |
| Privacy note, shown only when a model is set up | Your messages and panel setup are sent to the AI model. Readings are not. |
| Delete conversation | Delete "{title}"? This can't be undone. |

## 4. Technical shape

```
message -> interpret (model, else built-in) -> validated intent -> app runs it -> reply
```

The model only chooses an **intent**. The app computes, previews and applies.

| Piece | Where | Notes |
| --- | --- | --- |
| Intent schema (Zod) | `features/ai/domain/intent.ts` | create, refine, ask, investigate, scope, open dashboard, switch view, delete, clarify, help |
| Refinement | `features/ai/domain/refine.ts` | Pure: panel + change → panel + list of changes |
| Built-in interpreter | `features/ai/domain/` | Today's grammar plus intents, follow-ups and a minimum score |
| Answers | `features/ai/domain/answer.ts` | Phrases `computeStats` output and snapshot rows |
| Conversations | `features/ai/data/` | Zustand and IndexedDB, own key, schema version and migrations. Limit: 50 conversations. |
| Chat UI | `features/ai/pages/` | Loaded on first open, to protect the bundle budget |
| Endpoint | `api/assistant.ts` | Replaces `api/nl-panel.ts`. Same origin check, caps, limits and sanitising. |

- **Feature boundary.** The AI feature cannot import the dashboard store. The
  page hands it one set of callbacks (preview, add, update, delete, restore,
  open), extending today's `onAddPanel`. Data still comes through the query seam.
- **`PanelSpec` does not change.** Two different readings on one chart are not
  supported today, so "compare battery and motor temperature" gives two previews
  and says why. The prompts behind a refined panel are joined in `meta.prompt`.
- **`Panel` needs an optional fixed scope and window**, so an old preview shows
  its own window instead of following the scope bar.
- **Undo for delete is new.** The store puts a panel back in its exact place in
  all four views. In a view rearranged since, it returns to its old position and
  the others make room (`dashboards/domain/removal.ts`).
- **Undo never overwrites later work.** It is offered only while what it would
  reverse is still as the chat left it.
- **Performance.** The query client runs one query at a time. Only the newest
  preview stays live; older ones are collapsed and do not query.
- **What is sent:** the last 8 messages, the current panel setup, panel titles,
  project and range. A selected device is sent only as "a device is selected".
  The request size cap rises from 4 kB to fit this, and stays a fixed limit.
- **Rate limit.** 10 requests a minute per person suits single prompts and is
  tight for a conversation. Proposal: 20, with the daily cap unchanged.

## 5. Execution phases

Each phase ships on its own, passes `npm run verify`, and carries its tests.

| Phase | Size | Delivers | Done when |
| --- | --- | --- | --- |
| **0. Agree** (done) | S | ADR 0006: assistant endpoint, stored conversations, callback boundary. Your approval of this plan. | ADR accepted. It must record the exception to CLAUDE.md §8 "no network call". |
| **1. Stop wrong answers** (done) | M | Findings 1, 4, 5, 7, 8 and the dead request in 9, fixed in today's ask bar | The 14 review prompts are regression tests. None adds an unrelated panel or drops a detail silently. |
| **2. Conversation core** (done) | M | Intents, refinement, subject, conversation store. No visible change. | "battery temperature" → "bar chart" → "by region" yields one correct panel in unit tests |
| **3. Side chat** (done) | L | Dock, entry points, preview, Add and Update, Stop, accessibility | A panel can be built, refined twice and added by keyboard alone. The dashboard is unchanged before Add. |
| **4. Dashboard control** (done) | M | Range, project, device, dashboard, view; confirmed delete; Undo | Every action can be undone, and a deleted panel returns to its exact place in all four views |
| **5. Answers and Investigate** (done) | L | Data questions, Explain replaced by Investigate | Every figure in a reply equals the computed value. All six data states are tested. |
| **6. Full view and history** (done) | M | Expanded view, conversation list, rename, delete | Conversations survive a reload and recompute the same figures |
| **7. Model** (done) | M | `api/assistant.ts`, history sent, privacy note, fallback | Security review passes. A test proves the app sends no readings or device IDs. |
| **8. Finish** (done) | S | E2E journeys, performance check, README, screenshots | Initial bundle ≤ 250 KB gzipped. No worse frame time than before with the chat open. |

**Order.** Phase 1 is worth shipping even if the rest waits. Phases 4, 5 and 6
each need 3 and can be reordered. Phase 7 comes late so that the built-in
conversation is good on its own, since that is what runs without a key.

**Existing tests that will change:** `AskBar.test.tsx`, the add-panel journeys in
`e2e/dashboard.spec.ts`, the New panel focus check in `e2e/views.spec.ts`, the
Explain checks in `PanelShell.test.tsx`, and the `api/` tests.

## 6. Risks

| Risk | Response |
| --- | --- |
| Built-in matching feels limited in a chat | It lists what it can do, and says when it does not understand |
| Free models return poor intents | Strict validation, then fallback. Phase 7 replays the review prompts against the chosen model. |
| Text in a panel title or message tries to steer the model | Output can only be a known intent on known IDs. Panel changes still need a click. |
| The frame-time target is already missed at 24 panels | Measure before and after phase 3. Chat work must not make it worse. |
| Saved conversations are visible to anyone using this browser | Sign-in is a mock and dashboards already work this way. Revisit with real accounts. |

## 7. Not included

Voice, file upload, sharing conversations, alerts created from chat, building a
whole dashboard from one message, and causal root-cause claims.

## 8. How to tell it worked

- Fewer steps to a correct panel: one request and at most two refinements for
  the review prompts.
- No review prompt produces an unrelated panel.
- Five people try it without instructions. At least four build, refine and add a
  panel, and can say where a figure came from.

## 9. Approved with the plan

1. **New panel** opens the chat instead of focusing the ask bar.
2. **Investigate** replaces **Explain**.
3. The ask bar is hidden while the chat is open.
4. History keeps the latest 50 conversations and removes the oldest after that.
5. The rate limit rises from 10 to 20 requests a minute per person.
