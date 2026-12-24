# Plan: the guide bot

**Status:** all six phases built (2026-12-25). Differences from the plan are
listed under "As built" at the end.
Builds on [guide-bot-approach.md](guide-bot-approach.md), taking its section 9
suggestions: coach card layout, the name "Guide", English only, and no further
ideas for now.

## Rules for every phase

- Welcome cards, Help, hints, tips and Undo stay. Nothing is removed.
- Tests ship with each phase, and `npm run verify` passes before the next.
- No new dependency and no new backend.
- Each phase is usable on its own, so we can stop after any of them.

## Where the code goes

| Part | Place |
| --- | --- |
| Lessons, step checking, progress, stuck signs, question matching | `features/guide/domain/` (pure) |
| Guide state | `features/guide/data/` |
| Coach card and spotlight | `features/guide/pages/` |
| Reading app state and joining features | `app/GuideHost.tsx` |

The guide imports no other feature's stores or logic. `GuideHost` gives it a
small description of the screen (view, range, device, panels, what is open) and
the few actions it may take.

## Phase 0: practice copy

The riskiest part, so it comes first and alone.

- `startPractice()` and `endPractice()` in the dashboards store. The copy is a
  duplicate of the current dashboard, and **nothing is written to storage** while
  it is active, including which dashboard is open.
- Ending also restores project, region, device, range, view and theme.
- A reload or closed tab mid-practice opens your own dashboard, unchanged.
- A banner says "Practice copy: your dashboard is not changed", with **End**.
- Reset, the dashboard switcher and the speed test end practice first.
- Assistant messages during practice are not saved to your conversations.

**Done when:** tests show stored data is identical before and after adding,
moving and deleting in practice, including after a reload.

## Phase 1: the coach and two lessons

- A step: target, words, how to tell it is done, hint.
- Coach card with **Back**, **Skip step**, **Show chat** and **End**. On narrow
  screens it sits at the bottom and moves if it would cover the target.
- Spotlight that travels between targets, with a tap or drag pointer. It does not
  block the page, and does not animate with reduced motion.
- A step completes only when the app's state shows it.
- A target that is missing is said so, and the step can be skipped.
- Lessons: **Is anything wrong?** and **Look closer**.
- Entry points: "Walk me through it" on the welcome cards, the Assistant, Help
  and the command list.
- Keyboard: the card is reachable, steps are announced, `Esc` ends after asking.

**Done when:** both lessons can be finished by mouse, touch and keyboard at
desktop and tablet width, in both themes.

## Phase 2: all lessons, and adapting

- Lessons: **Four views**, **Ask for a panel**, **Make it yours**, **Investigate**.
- Opening question: Find a problem, Build a dashboard, or Just looking.
- Skills already shown, in a lesson or by yourself, are skipped, and said so.
- Leaving keeps your place: "Carry on where we stopped?"
- "Teach me everything again" clears progress.

**Done when:** every lesson finishes without an AI key, and a browser test walks
each one.

## Phase 3: questions, and knowing the screen

- Ask at any point; the lesson waits and then offers to carry on.
- Matching by words to lessons and Help topics, with "Show me".
- "What is this?" explains the panel or control you select next.
- Live facts (silent count, limits passed, freshness) come from the panel's own
  results. No figure is written by hand or by a model.
- No match: say so and offer the three closest topics.
- Data questions and panel requests keep working as they do now.

**Done when:** a list of at least 40 sample questions maps to the expected topic,
and existing Assistant tests pass unchanged.

## Phase 4: AI for unusual wording

- One new reply kind from the model: `guide`, holding a topic or lesson id from a
  fixed list. It returns no wording.
- Used only when word matching finds nothing. Without a key, phase 3 applies.
- Device names stay redacted, as they are now.
- Changes `api/`, so it needs a security review and an architecture record first.

**Done when:** unknown ids are rejected, and failures and quota limits fall back
quietly to phase 3.

## Phase 5: stepping in when stuck

| Sign | Offer |
| --- | --- |
| No progress on a step for 30 seconds | The hint |
| Three presses away from the target | Point again |
| A panel added and deleted within a minute | Lesson "Ask for a panel" |
| An empty or failed panel for 20 seconds | Explain why |
| The same Help search twice | A matching lesson |

- Outside a lesson: at most one offer per visit, never alongside a tip.
- "Don't offer again" and the existing tips switch both work.
- Times are starting values, to adjust after watching users.

**Done when:** each sign has a test for firing and for staying quiet.

## Risks

| Risk | Answer |
| --- | --- |
| Practice copy overwrites real work | Phase 0 alone, tested before any lesson exists |
| Two tabs open | Practice never writes, so the other tab is unaffected |
| Spotlight breaks when the layout changes | It follows the target, and tests cover resize and scrolling |
| Slower dashboard | The guide loads only when started, and watches only what a step needs |
| Coach and tips talk over each other | Tips are paused during a lesson |

## Not included

Voice, other languages, a character or face, the practice incident, and "What's
new" lessons.

## After building

Watch two or three service engineers on a tablet. Can they finish a lesson, and
then do the same task alone?

## As built

- A panel explanation states its silent count. Limits and freshness come from
  "What do its readings say?", which runs the existing Investigate on that panel.
- "Skills shown by yourself" covers range, device, views, silent count, expand,
  Investigate and Undo. It does not yet cover asking for or arranging panels.
- A reload mid-practice keeps the dashboard unchanged, but the address keeps the
  range and device you were practising with.
- The AI change has had no separate security review.
- Not yet tried with real users.
