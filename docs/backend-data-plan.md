# Plan: move BytePrism's data to a free backend

**Date:** 24 December 2026 · **Status:** proposed, nothing built yet

## 1. Summary

Today every piece of data lives in, or is produced by, the browser. This plan
moves it behind an API on Vercel's free plan, with a free Neon Postgres database.
The React app keeps its screens, charts and `PanelSpec`.

| Data | Today | After |
| --- | --- | --- |
| Projects, devices, streams, rollouts, routes | TypeScript files in the bundle | Postgres |
| Readings | Formula in a browser Web Worker | Same formula, run on the server, using devices from Postgres |
| Dashboards and assistant chats | IndexedDB, one browser only | Postgres, per user |
| Sign-in | Mock: any password works | Real accounts and sessions in Postgres |
| Theme, view, sidebar | `localStorage` | Postgres, with a small local copy so the page does not flash the wrong theme |

Readings stay **simulated**. "Backend driven" here means the browser no longer
holds or invents them. It does not make them real telemetry.

### Decisions already made

1. Readings are computed on the server, not stored as rows.
2. Everything else goes in the database.
3. Live refresh changes from 5 seconds to 30 seconds.
4. If the backend fails, the app says so. There is no browser fallback.
5. People sign in with email and password, and sign-up is open. The existing demo
   button opens a private guest workspace, deleted after 7 days. With no email
   service, addresses are not verified and there is no self-service password
   reset: the project owner resets a password with a script.

## 2. Why readings are not stored

The current catalog has 2,401 devices. At their declared reporting rates they
would produce about 55,800 rows a minute. Even one row per minute per stream is
about 25,800 rows a minute, or 37 million a day. Neon's free plan holds 1 GB.

Computing on request keeps every device and the full 7-day range at no storage
cost. If real devices arrive later, only the query function's internals change.

## 3. Target design

```
Browser (React)
  |  GET  /api/catalog        projects, devices, streams (at start-up)
  |  GET  /api/query?...      one panel's readings
  |  *    /api/auth/*         sign up, sign in, sign out, who am I
  |  *    /api/workspace/*    dashboards, chats, preferences
  |  POST /api/assistant      exists today; reads the catalog from the database
  v
Vercel CDN  -- shares identical catalog and reading answers for 30 s
  v
Vercel Functions (Node runtime)
  |  query engine = today's generator, aggregation and downsampling code
  |  catalog held in memory, re-checked by version number
  v
Neon Postgres (free)
```

- **One repository, one deployment.** The API stays in `api/`, beside `assistant.ts`.
- **One request per panel.** This keeps `useQuery`, cancellation and
  panel-by-panel loading as they are, and lets the CDN share answers.
- **Function and database go in the same region**, or every database call pays
  for the distance.

### Tables

| Table | Holds |
| --- | --- |
| `projects`, `devices`, `streams`, `stream_fields`, `rollouts`, `routes` | The catalog, seeded from today's files so nothing changes on screen |
| `catalog_version` | One number, raised on each catalog change, so servers know to reload |
| `users`, `sessions` | Email, password hash; hashed session token and expiry |
| `dashboards` | Owner, `PanelSpec` document as JSON, schema version, revision number |
| `conversations` | Owner, messages as JSON, schema version |
| `preferences` | Owner, theme, view, sidebar |

Dashboards stay whole JSON documents. `PanelSpec` is already the validated
contract, and splitting it into columns would create a second one.

## 4. Will it stay free?

Measured on the development machine by running every panel query of each seeded
dashboard once over 6 hours. Vercel's processors may be slower, so treat the
viewing hours as an upper estimate and measure again after Phase 2.

| One refresh of | Queries | CPU |
| --- | --- | --- |
| Fleet Overview (1,200 devices) | 34 | 1.67 s |
| OTA Rollout | 10 | 0.89 s |
| Platform Health | 10 | 0.75 s |
| Battery Health | 9 | 0.59 s |
| Truck Operations | 14 | 0.27 s |
| National Freight | 4 | 0.11 s |

| Free allowance per month | Fleet Overview, open and live |
| --- | --- |
| Vercel: 4 CPU-hours | about 72 viewing hours at 30 s (12 at 5 s), before any sharing |
| Vercel: 1 million function calls | about 245 hours at 30 s |
| Vercel: 100 GB transfer | not a concern: about 310 kB per refresh, excluding maps |
| Neon: 100 compute-hours | about 400 hours awake at the smallest size (0.25 unit, to confirm at setup) |
| Neon: 1 GB storage | not a concern: catalog and documents only |

**CPU is the limit that matters.** Four measures protect it:

1. Round each time window to a 30-second step, so people viewing the same panel
   ask for the same URL and the CDN answers the repeats.
2. Stop refreshing while the browser tab is hidden.
3. Keep the catalog in server memory. Readings then rarely wake the database,
   which matters because Neon sleeps only after 5 idle minutes.
4. Do not run a keep-awake or scheduled job.

If the allowance runs out, Vercel can pause the site and it does not resume by
itself. Neon's free plan needs no card. Do not add a card to either service, so
that a busy month stops the demo instead of producing a bill.

## 5. Parts that need care

**The catalog is imported directly in about 30 files.** Calls such as
`getFleet()` are synchronous. Rewriting every caller to wait would be a large,
risky change. Instead, the app loads the catalog once behind the existing boot
screen, fills an in-memory registry, and those functions read from it. Callers
stay the same. Code that reads the catalog while a file is loading must change:
the stream index in `streams.ts`, `platform.ts`, and the assistant's prompt.

**The query client sends one request at a time.** That suits one Worker but is
too slow over a network. It moves to about 6 at once, keeping the priority order.

**Map data is binary.** `TrackData` uses typed arrays, which plain JSON turns
into very large text. It needs a compact encoding. Playback for 1,200 devices is
about 1.9 MB in binary.

**A failed refresh must stay honest.** Today any error replaces the panel. The
new rule: with no data yet, show the error and Retry. With data on screen, keep
it, marked "Couldn't refresh, showing data from 14:32". This extends the
`QueryResult` type, so the compiler finds every place that must handle it.

**The server's clock decides staleness.** A wrong clock on a laptop must not
make healthy devices look silent.

**Two tabs can edit one dashboard.** Each save sends the revision it started
from. If the stored one is newer, the save is refused and the user is told,
so nobody's work is silently overwritten.

**Existing browser dashboards must survive.** On first sign-in the app offers to
import them through the existing migration code. The browser copy is deleted only
after the server confirms the import.

### Security

- Passwords are hashed with `scrypt`, built into Node. The session is a random
  token in an `HttpOnly`, `Secure`, `SameSite=Lax` cookie; only its hash is stored.
- Every workspace query filters by the signed-in user, with tests that one user
  cannot read or change another's data.
- Sign-in attempts are limited in the database, because in-memory limits reset
  whenever a function restarts.
- **Catalog and readings are public.** That is what lets the CDN share them, and
  it is acceptable only because they are invented. Real telemetry must sit behind
  sign-in first, which also gives up that sharing.
- Query input is validated with Zod, with caps on range, points and rows.

## 6. Phases

Each phase can be merged and released alone, and ends with `npm run verify` passing.

| # | Phase | Done when |
| --- | --- | --- |
| 0 | **Decide and set up.** ADR 0007, update the "no backend" rule in `CLAUDE.md`, create Neon, add the connection string to Vercel | A health endpoint reads from the database on a preview deployment |
| 1 | **Catalog from the database.** Tables, seed script, `/api/catalog`, client registry, catalog load and failure screens | Renaming a project in the database changes it in the app without a deployment, and the project and device lists are gone from the bundle |
| 2 | **Readings from the server.** Move the query engine to the server, `/api/query`, HTTP query client, caching, 30-second refresh, map encoding, failed-refresh state | The browser has no Worker or generator. Server answers match the old ones for the same inputs. CPU is re-measured on Vercel |
| 3 | **Accounts.** Sign-up, sign-in, sessions, sign-out, guest demo workspace and its clean-up, password reset script | A wrong password is refused and a session survives a reload |
| 4 | **Dashboards, chats and preferences.** Workspace API, revision check, browser import, save-failed notice | A dashboard made in one browser opens in another, and existing browser dashboards import without loss |
| 5 | **Harden and document.** Security review, usage check, README and architecture docs | Limits tested, documents match what is built |

**Phases 1 and 2 deliver the original goal: data that comes from the backend.**
Phases 3 and 4 follow from putting everything in the database. They are a
sensible place to pause and review.

### Testing

- The strongest check for Phase 2 is a comparison: record answers from today's
  Worker for fixed inputs, then require identical answers from the server.
- API tests run against PGlite, a Postgres that runs inside Node, so CI needs no
  cloud database, secret or cost. It can also serve local development.
- End-to-end tests cover backend down, slow, and session expired.

### New dependencies (approved through ADR 0007)

| Package | Why |
| --- | --- |
| `@neondatabase/serverless` | Reaches Postgres over HTTP, which suits short-lived functions |
| `@electric-sql/pglite` (development only) | Real Postgres in tests, without a server |

`idb-keyval` can be removed once the browser import is no longer needed.

## 7. Alternatives rejected

| Alternative | Why not |
| --- | --- |
| Supabase free | Includes sign-in, but pauses after a week without activity, which is likely for a demo |
| JSON files served by Vercel | Free and simple, but changing data needs a deployment |
| Store simulated readings | Needs a writing job and about a tenfold cut in devices to fit |
| A separate backend service | A second host to run and secure, with no gain at this size |
| Next.js | A rewrite that does not help the goal |
| Sign in with GitHub | No passwords to protect, but every viewer needs a GitHub account |

## 8. Open question

**Is this for a company demo?** Check that Vercel's current terms allow your use
on the free plan. The plan pages reviewed do not settle this.

## Sources

Checked 24 December 2026: [Vercel Hobby plan](https://vercel.com/docs/plans/hobby),
[Vercel fair use](https://vercel.com/docs/limits/fair-use-guidelines),
[Neon pricing](https://neon.com/pricing), [Supabase pricing](https://supabase.com/pricing).
