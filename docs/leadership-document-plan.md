# Plan: POC document for the CEO and CTO of Bytebeam

**Date:** 29 December 2026 · **Status:** done, except where section 8 says otherwise

## 1. Purpose

Explain BytePrism to the CEO and CTO so they can **evaluate the work**. It makes no request
for budget or a pilot.

- **CEO:** should understand what it is and why it matters from the first screen and the
  feature summary.
- **CTO:** should be able to judge how it is built, how it behaves when things fail, and
  how it was tested.

## 2. Decisions made

| Topic | Decision |
| --- | --- |
| Format | README, plus a matching HTML page with internal scrolling |
| Goal | Evaluate the work |
| Main content | A brief on the application, then the features list with a summary of each |
| Developer content | Moves from the README to `docs/development.md`; nothing is lost |
| Limits | Short, not a main section. Simulated data is stated once near the top; the rest is linked |

## 3. What will be delivered

| File | Content |
| --- | --- |
| `README.md` | The leadership document, with a five-line quick start at the end |
| `docs/overview.html` | The same story for presenting: one file with pictures embedded, so it can be emailed and opened offline |
| `docs/development.md` | Today's README: setup, architecture, decisions, performance, deployment, tests, known gaps |
| `docs/images/app/` | The new screenshots |
| `scripts/capture-docs.mjs` | Takes every screenshot again with one command |

GitHub shows an `.html` file as code, not as a page. Open it from disk or send the file.

## 4. README outline

| # | Section | Content |
| --- | --- | --- |
| 1 | **BytePrism in brief** | Three or four sentences, one main picture, and "all telemetry is simulated" |
| 2 | **The two ideas** | Ask for a panel instead of configuring one; never show a silent device as live |
| 3 | **Features at a glance** | Table: feature, what it does, why it matters, link to its picture |
| 4 | **Tour of the application** | Sign-in, dashboards, four views, device view, map, editor |
| 5 | **The assistant** | Create, refine, ask, investigate, delete with confirmation |
| 6 | **When things go wrong** | Panel states, error pages, session end, failed save |
| 7 | **Users and access** | Admin screen, first sign-in, history |
| 8 | **How it is built** | One diagram, the stack in one table, test counts |
| 9 | **Scope of this POC** | Three or four lines on limits, linked to the full list |
| 10 | **Run it and read more** | Quick start and links |

Sections 4 to 7 show their main picture directly. Extra pictures go in expandable blocks,
so the page stays short.

## 5. HTML page: where scrolling is used

| Part | Behaviour |
| --- | --- |
| Section menu | Stays at the side; scrolls by itself if the window is short |
| Screenshot galleries | Scroll sideways inside their own frame; click to enlarge |
| Long full-page pictures | Scroll up and down inside a fixed-height frame |
| Wide tables | Scroll sideways inside their frame, never the whole page |

Scroll areas work by keyboard, the page works on a phone, and printing shows everything
without cut-off frames.

## 6. Screenshots

About 36, at 1440 × 900 in the light theme unless noted. **Main** pictures are shown
directly in the README; the others are in expandable blocks and the HTML galleries.

### Application pages

| # | Screen | Main |
| --- | --- | --- |
| 1 | Sign-in page with product tour | Yes |
| 2 | Fleet Overview, Board view | Yes |
| 3 | Orbit view | Yes |
| 4 | Ledger view | Yes |
| 5 | Topology view | Yes |
| 6 | Full Board, top to bottom, showing the chart types | |
| 7 | Battery Health dashboard | |
| 8 | Truck Operations dashboard | |
| 9 | OTA Rollout dashboard | |
| 10 | Platform Health & Ingest dashboard | |
| 11 | National Freight map, one truck selected with its trail | Yes |
| 12 | One device's view | |
| 13 | Panel editor | Yes |
| 14 | Expanded panel | |
| 15 | Command palette (Ctrl+K) | |
| 16 | Help panel and guided walkthrough | |
| 17 | Board in the dark theme | |
| 18 | Tablet width | |

### Assistant

| # | Screen | Main |
| --- | --- | --- |
| 19 | Panel preview refined by a follow-up message | Yes |
| 20 | Answer to "which scooters have the hottest battery?" | Yes |
| 21 | "Show me temperature": it asks which one | |
| 22 | Investigate a panel | |
| 23 | Delete confirmation, then Undo | |

### Errors and data states

| # | Screen | How it is produced | Main |
| --- | --- | --- | --- |
| 24 | Stale panel, with silent devices counted | Open a silent device from the demo data | Yes |
| 25 | Loading | Palette: "make every panel load slowly" | |
| 26 | Empty: no readings in this window | Palette: "show every panel with no data" | |
| 27 | Empty: this fleet doesn't send this stream | Truck Operations on a scooter project | |
| 28 | Panel failed, with Retry | Palette: "show every panel as failed" | Yes |
| 29 | Refresh failed, older data kept and dated | Block the data request after loading | |
| 30 | Page not found (404) | Open an unknown address | Yes |
| 31 | Server unavailable at start-up | Return a 503 for the catalog | Yes |
| 32 | Session ended, sign in again | Clear the session, then make a change | |
| 33 | Sign-in refused: wrong password, disabled account | Real sign-in attempts | |

The third kind of empty, "No devices match these filters", is added if a normal filter can
reach it. The "screen crashed" page needs a deliberate fault in the code, so it is
described in words and not pictured.

### Users and access

| # | Screen | Main |
| --- | --- | --- |
| 34 | Users screen with accounts and history | Yes |
| 35 | Add user, with the one-time temporary password | |
| 36 | "Choose your password" at first sign-in | |

## 7. How the screenshots are taken

- By script, from the running app, against a temporary in-memory database. Your real
  database is not touched.
- With the AI model switched off, so pictures are repeatable and nothing is sent outside.
  Captions say the replies use built-in matching.
- With invented test addresses. Temporary passwords shown belong to accounts that vanish
  when the script ends.
- Each picture waits for its expected text, so a half-loaded screen fails the script.
- Every picture is then looked at before it is used.

## 8. Out-of-date material found

| Where | Problem | Action |
| --- | --- | --- |
| `docs/images/01-sign-in.png` | Says any email and password signs you in; no longer true | Replace |
| `docs/images/02` to `09` | Older interface, before accounts and the new toolbar | Retake those still used |
| `docs/architecture.md` | Says there is no database and that sign-in is a mock | Correct those statements |
| `scripts/capture-showcase.mjs` | Signs in by a method the app no longer uses | Reuse the new script's sign-in |
| `src/assets/showcase/` | Sign-in tour pictures may be old | Check; retake only if you agree |
| `docs/user-management-plan.md` | Says "nothing built", but it is | Update its status line |
| ADR 0012 | Mentioned in the code; the file did not exist | Written since, with the user management work |

## 9. Order of work

| Step | Work | Done when |
| --- | --- | --- |
| 1 | Capture script and all pictures | Every listed screen is captured and checked by eye |
| 2 | Move developer content to `docs/development.md` | Every current README section is there and links work |
| 3 | Write the README | It follows section 4; every claim matches the app |
| 4 | Build the HTML page | Scrolling, keyboard, phone width and print all checked |
| 5 | Correct the out-of-date documents | Section 8 items closed or listed as left |
| 6 | Final check | Links and pictures load; `npm run verify` passes |

Nothing is committed until you approve it.

## 10. Rules for the text

- Plain words first, technical detail after. No unproven claims such as "faster than Grafana".
- Figures come from a run made for this document. On 29 December 2026, the type check and
  all 2,185 unit and component tests passed. The browser tests have not been run yet.
- User management is included because it is built, but it is not committed yet. It must be
  committed before the README is shared.

## 11. Confirmed

| # | Question | Decision |
| --- | --- | --- |
| 1 | Demo device names start with `ZYPP-DEL`, and Zypp Electric's logo is on Bytebeam's site. The CEO may read this as real customer data | Keep the names and state clearly that devices and readings are invented. Renaming them is a separate code change |
| 2 | Should the document name you as the author? | Yes: Ankur Bhatnagar |
