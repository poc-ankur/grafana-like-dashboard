# BytePrism: architecture of the proof of concept

**Date:** 24 December 2026 · **Status:** describes the proof of concept as built, followed by a proposal for production.

**How to read this.** Sections 1 and 2 are for any reader. Sections 3 to 10 are technical and describe what is built. Section 11 is a **proposal that is not built**. For the AI features in plain English, see [How AI works in BytePrism](how-ai-works.md).

---

## 1. Summary

BytePrism is a dashboard for fleets of connected electric vehicles and related equipment. It is a simplified, opinionated take on Grafana, and it sets out to prove two things:

1. **Asking for a chart should be faster than configuring one.** You type a sentence; a form editor remains for precise changes.
2. **A dashboard should never mislead about its own data.** A device that stopped reporting is counted and labelled, and left out of averages. It is never drawn as a healthy flat line.

The proof of concept (POC) is a web application with a small server and a Postgres database behind it. Accounts, dashboards and conversations are real and saved. The telemetry is **simulated**: there are no real devices. An optional function talks to an AI model.

![The main dashboard](images/app/02-board.jpg)

## 2. What the POC does

| Capability | What the user gets |
| --- | --- |
| Dashboards | Add, edit, delete, drag and resize panels; 19 chart types; layout is saved to the account |
| Four views | Orbit, Ledger, Topology and Board show the same panels and data in different layouts |
| Scope | Project, device, region and time range apply to every panel and are kept in the web address |
| Assistant | Create and refine panels by typing, ask questions about the data, change what is shown, delete with confirmation |
| Honest data | Loading, three kinds of "empty", error and stale are all shown differently |
| Access | Keyboard-operable grid, command palette (Ctrl+K), light and dark themes |

| Sign in | Orbit view |
| --- | --- |
| ![Sign-in page](images/app/01-sign-in.jpg) | ![Orbit view](images/app/03-orbit.jpg) |

---

## 3. System context

![Whole system](images/diagrams/01-system-context.png)

| Part | Runs in | Job |
| --- | --- | --- |
| React application | Browser | Screens and interaction |
| Query client | Browser | Asks the server, cancels what is out of date |
| `api/` functions | Vercel | Catalog, sign-in, saved work; simulates telemetry, aggregates and downsamples it |
| Postgres | Neon | Projects, devices, streams, accounts, sessions, saved documents |
| Assistant logic | Browser | Reads requests, computes answers, applies changes |
| `localStorage` | Browser | A copy of theme and layout choices, guide progress |
| `api/assistant.ts` | Vercel edge function | Keeps the AI key private and forwards a narrow request |
| AI model service | External, optional | Says what a message is asking for |

## 4. Technology

| Area | Choice |
| --- | --- |
| Language and build | TypeScript (strict), Vite |
| UI | React 19, React Router 7, Tailwind 4 with CSS tokens |
| State | Zustand, one store per slice |
| Charts | uPlot (canvas) for time series, hand-written SVG for the rest |
| Drag and drop | dnd-kit with a custom grid engine |
| Validation | Zod |
| Storage | Neon Postgres; saved work as schema-versioned documents |
| Tests | Vitest (unit and component), Playwright (end to end) |

## 5. Code structure

![Code layers](images/diagrams/02-code-layers.png)

```
src/
  app/                 composition: routing, shell, command palette, data wiring
  features/<name>/
    data/              stores, persistence, migrations
    domain/            pure logic and schemas (no React, no browser, no I/O)
    pages/             React components
  shared/              charts, query, storage, catalog, scope, analytics, design
api/
  assistant.ts         the edge function
  auth, catalog, query, workspace, health   the Node functions
  _lib/                their rules, tested separately; engine/ simulates telemetry
e2e/                   Playwright journeys
```

Two rules hold the structure together, and `src/architecture.test.ts` checks them on every test run:

- A feature does not import another feature's `data/` or `domain/`. When one feature needs another to act, the page that owns both passes it a function. For example, `AssistantHost` gives the assistant the operations it may perform on the dashboard.
- `domain/` stays pure, so most logic is testable without a browser.

## 6. The two central contracts

**`PanelSpec`** (`src/features/dashboards/domain/panelSpec.ts`) describes one panel. The editor writes it, the server stores it, the query layer reads it, and the assistant produces it.

```ts
{ id, title, viz,
  query:   { stream, field, extraFields, scope, groupBy, cohort, aggregation },
  options: { unit, decimals, thresholds, useCatalogThresholds, map },
  layouts: one position per view style,
  meta:    { createdBy, prompt, createdAt } }
```

(Simplified; the schema file is the authority.) Changing it requires a migration and a migration test.

**`QueryResult`** (`src/shared/query/types.ts`) is what a panel renders. It is a union of fixed shapes, so the type checker forces every state to be handled.

![Six data states](images/diagrams/07-data-states.png)

## 7. Data flow

![Query flow](images/diagrams/03-query-flow.png)

1. A panel combines its `PanelSpec` with the current scope and time range into a request.
2. `useQuery` cancels any older request from the same panel, so a slow old answer cannot overwrite a newer one.
3. The query client sends up to six requests at a time to the server, high-priority ones first.
4. The server selects devices, generates readings, aggregates them and downsamples them (LTTB, which keeps spikes).
5. The result returns with freshness information, including how many devices are silent.

**Simulated data.** A reading is calculated from device, stream, field and time, so any time window can be asked for and gives the same numbers each time. The catalog (`src/shared/catalog/`) defines seven projects (two-wheelers, trucks, battery storage, a platform project) and their streams. Scripted situations, such as silent devices, are built into the data so that every state can be seen.

**The swap point.** `src/app/dependencies.ts` is where data access is wired. Real telemetry would replace the simulated readings behind the same request and result types.

## 8. AI assistant (summary)

The model is used **only to understand a request**. It returns one "intent" from a fixed list. The application looks up everything the intent names, runs the queries, computes every figure and writes the reply. Without a key, or if the call fails, built-in matching does the understanding instead.

![AI decision flow](images/diagrams/04-ai-decision-flow.png)

Full explanation: [How AI works in BytePrism](how-ai-works.md).

## 9. Security, privacy and deployment

![Deployment](images/diagrams/08-deployment.png)

| Control | Where | Limit of the control |
| --- | --- | --- |
| AI key only on the server | `api/assistant.ts` | none known |
| Failures say what, never why; a reference finds the cause in the log | `api/_lib/http.ts` | none known |
| Same-site requests only | `api/_lib/assistant.ts` | A script can forge the headers; this is not authentication |
| Body limit 16 kB, closed schema | `api/_lib/assistant.ts` | none known |
| Device IDs removed before sending | `features/ai/domain/intent.ts` | Pattern and catalog based; other sensitive free text is sent as typed |
| Rate limit: 20 a minute per IP, 400 a day | `api/_lib/assistant.ts` | Held in one instance's memory; resets on a cold start |
| 10-second upstream timeout, at most 2 attempts | `api/assistant.ts` | none known |
| Sign-in: hashed passwords, HttpOnly session cookie, 2 hour sessions, 15 minute idle limit, attempt limits | `api/auth.ts`, `api/_lib/auth.ts` | No single sign-on or two-step sign-in. Telemetry and the catalog can be read without signing in |
| Admin actions checked by the server and recorded | `api/_lib/admin.ts` | The history is kept in the same database, so it is not tamper-proof |

CI (`.github/workflows/ci.yml`) runs `npm run verify` (type check, lint, unit, component and end-to-end tests). `vercel.json` sends every app route to `index.html`.

## 10. Known limitations of the POC

| Limitation | Effect |
| --- | --- |
| "Silent" counts differ between places | A device is stale after three missed reports of the stream being shown. The Orbit header counts heartbeats (every 60 s) while a battery panel counts battery readings (every 10 s), so the two show different numbers (20 and 59 in the screenshots) |
| Data is simulated | No statement about real ingestion or query performance can be made from the POC |
| No per-fleet access or sharing | There are two roles, Admin and User. Each user sees their own dashboards; every user sees every fleet |
| Free plans | The database sleeps when idle, so the first request is slow |
| Frame-time target not met at 24 panels | Measured at 33 to 334 ms against a target of 16.7 ms (p95); needs a performance pass |
| Rate limit is per instance | Add a platform firewall rule before any public use with a paid key |
| Map covers India only | Bundled outlines, no streets or geofences |

---

## 11. Proposed production architecture (not built)

Vendor-neutral, sized for **100,000 devices or more**. Product names are examples, not selections.

![Proposed production architecture](images/diagrams/09-production-architecture.png)

### 11.1 What changes from the POC

| POC today | Production proposal |
| --- | --- |
| Server function generates data | Devices publish over MQTT/TLS into a broker cluster and event log |
| Aggregation per request | Stream processor builds rollups; a time-series database answers queries |
| Staleness computed from generated times | A latest-state cache holds each device's last-seen time |
| One shared catalog in Postgres | Per-customer device and stream registry in a database |
| Saved work as one document per user | Dashboards and conversations in their own tables |
| Email and password | OIDC identity provider, roles, separation between customers |
| One edge function | API gateway plus an AI gateway with redaction, limits and audit |

**What can be kept:** the React application, `PanelSpec`, the `QueryRequest` and `QueryResult` shapes, the six data states and the closed intent contract.

**What needs rework besides the backend:**

- Device-ID redaction uses the built-in catalog; it would have to use the live registry.
- The AI prompt contains the whole catalog; with many customers it must contain only that customer's streams, both for isolation and to keep requests small.
- Answers that are recomputed "as of" a past time need that history to still be stored.

### 11.2 Sizing

The message rate and message size of real devices are **not known**. The table shows 100,000 devices at different rates. The storage column uses **200 bytes per message as a placeholder** for raw, uncompressed data; replace it with a measured value.

| One message per device every | Messages per second | Messages per day | Raw data per day at 200 B |
| --- | --- | --- | --- |
| 1 s | 100,000 | 8.64 billion | 1.73 TB |
| 5 s | 20,000 | 1.73 billion | 346 GB |
| 10 s | 10,000 | 864 million | 173 GB |
| 30 s | 3,333 | 288 million | 58 GB |
| 60 s | 1,667 | 144 million | 29 GB |

A device that sends several streams multiplies these figures. Plan for reconnect bursts too: devices that buffer while offline send their backlog at once.

### 11.3 Design points

- **Query by resolution.** Keep raw data for a short time and rollups (for example 1-minute and 1-hour) for longer, so a 7-day chart does not scan raw rows.
- **Scale by partitioning** the event log and database by customer and device.
- **Keep staleness honest** by recording both the device's timestamp and the arrival time, so late backfilled data is not mistaken for live data.
- **Live updates** pushed for visible panels only.

![Proposed AI flow](images/diagrams/10-production-ai-flow.png)

### 11.4 Decisions needed before building

1. Message rate, message size and number of streams per device.
2. How long to keep raw data and rollups.
3. Where data must reside, and which regulations apply.
4. Uptime and query-speed targets.
5. How strictly customers must be separated (shared or dedicated storage).
6. Cloud or on-premises, and budget.
7. Identity provider.
8. Whether message text may go to an external AI provider, or the model must be self-hosted.

---

## 12. Further reading

- [README](../README.md)

*Screenshots were taken from the development server with the AI model switched off, using a test address. Diagram sources are the `.svg` files in `images/diagrams/`.*
