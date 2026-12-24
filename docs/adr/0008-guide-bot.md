# ADR 0008: A guide bot that leads walkthroughs on a practice copy

- **Status:** accepted
- **Date:** 2026-12-25
- **Deciders:** product owner (approved in chat), from `docs/guide-bot-plan.md`

## Context

Help explains the app but does not lead anyone through it. A walkthrough has to
let people delete and move panels without risk to their work, watch what the
app shows, and reach features that may not import each other.

## Decision

1. **A `guide` feature, joined to the rest in `app/`.** `app/GuideHost` and
   `app/GuideAssist` read app state and hold the practice copy's lifetime. The
   assistant asks for help answers through `shared/help/appHelp.ts`.
2. **Practice is a copy that is never written.** The dashboards store and the
   assistant store both stop saving while it is open.
3. **No new dependency.** The spotlight and card are ordinary elements.
4. **The model may name a lesson or topic and nothing else.** One added intent,
   `guide`, carrying an id from `shared/help/guideIds.ts`. The endpoint, its
   limits and what is sent to it are unchanged.

## Consequences

- With no key, word matching answers; the model only adds unusual wording.
- A new Help topic must be added to the id list; a test fails otherwise.
- A step is "done" by looking at the app, so a redesigned control can stall a
  lesson. Each step can be skipped, and a browser test walks the lessons.
- Changes to the endpoint's prompt have not had a separate security review.
