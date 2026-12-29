# BytePrism

**A fleet telemetry dashboard for connected vehicles: ask for a chart in plain words, and trust what it shows.**

Proof of concept by **Ankur Bhatnagar** · December 2026

![The main dashboard, with 1,200 scooters in view](docs/images/app/02-board.jpg)

> **About the data.** All devices and readings in this document and in the app are invented. They come from a simulator, not from real vehicles or customers. Some device names, such as `ZYPP-DEL-0001`, resemble real companies; they are only labels, and no customer data is used.

## BytePrism in brief

BytePrism is a working web application for people who run fleets of connected vehicles and batteries. It shows the health of a fleet, helps find the devices with a problem, and lets a user build a dashboard by typing what they want to see.

It covers the full path: sign-in, dashboards, an assistant, a map, user management, and clear behaviour when something fails. Accounts and dashboards are saved in a database. The telemetry is simulated.

## The two ideas

**1. Asking for a chart should be quicker than configuring one.** Most dashboard tools start with a chart picker, a query editor and pages of options. Here the user types "pack voltage by model", sees a preview, and adds it. A form is still there for exact changes.

**2. A dashboard should never mislead about its own data.** If a scooter stops reporting, many charts keep drawing its last value as a flat, healthy-looking line. BytePrism marks it as stale, leaves it out of averages, and says how many devices are silent.

## Features at a glance

| Feature | What it does | Why it matters |
| --- | --- | --- |
| [Dashboards](#dashboards) | Six ready-made dashboards; add, edit, move, resize and delete panels | Useful from the first sign-in, and shaped by each user |
| [19 chart types](#dashboards) | Lines, gauges, tables, heatmaps, maps and more | The right chart for each kind of reading |
| [Four views](#four-views-of-the-same-data) | The same data arranged to answer four different questions | A manager and an engineer can start from different places |
| [Fleet to device](#from-the-fleet-to-one-device) | Pick a device and the whole dashboard shows only that one | No separate device dashboard to build |
| [Map](#map) | Live positions across India, with playback | See where a problem is, not only that it exists |
| [Assistant](#the-assistant) | Creates charts, answers questions, explains a panel | No query language to learn |
| [Honest data states](#when-something-goes-wrong) | Stale, empty, loading and failed all look different | Nobody acts on a figure that is not current |
| [User management](#users-and-access) | An admin adds, disables and removes users, with a history | Access is controlled and traceable |
| Help and walkthrough | Searchable help and guided practice on a copy of the dashboard | New users learn without risk |
| Themes, tablet, keyboard | Light and dark, tablet and phone layouts, full keyboard use | Works for more people in more places |

## A tour of the application

### Sign-in

Users sign in with an account their admin created. "Try the demo" opens a private workspace without an account.

![The sign-in page, with a product tour beside the form](docs/images/app/01-sign-in.jpg)

### Dashboards

Everything on a page follows the filters at the top: fleet, device, region and time range. They are kept in the web address, so a link opens exactly the same view. Figures refresh every 30 seconds.

A panel can be changed by form as well as by asking. Changes show straight away, and Escape undoes them.

![Editing a panel: the chart updates while the form is open](docs/images/app/13-panel-editor.jpg)

<details>
<summary>More dashboard screens (9)</summary>

**Fleet Overview, top to bottom.** One board showing most of the chart types.

![The full Fleet Overview board](docs/images/app/06-board-full.jpg)

**Battery Health.** Six battery packs are running hot in this demo story.

![Battery Health dashboard](docs/images/app/07-battery-health.jpg)

**Truck Operations.** The app labels this fleet as assumed, not a Bytebeam customer.

![Truck Operations dashboard](docs/images/app/08-truck-operations.jpg)

**OTA Rollout.** A firmware update sent out group by group; group B is failing and rolling back.

![OTA Rollout dashboard](docs/images/app/09-ota-rollout.jpg)

**Platform Health & Ingest.** The platform's own message intake, with invented figures.

![Platform Health and Ingest dashboard](docs/images/app/10-platform-health.jpg)

**One panel, expanded.** How to read the chart, its limits and its settings.

![An expanded panel](docs/images/app/14-expanded-panel.jpg)

**Command list (Ctrl+K).** Dashboards, fleets, time ranges and views, from the keyboard.

![The command list](docs/images/app/15-command-palette.jpg)

**Help and guided walkthrough.** Practice runs on a copy, so the real dashboard is not changed.

![Help beside a guided walkthrough](docs/images/app/16-help-and-guide.jpg)

**Dark theme.** Every screen has both themes.

![The dashboard in the dark theme](docs/images/app/17-dark-theme.jpg)

</details>

### Four views of the same data

Each view answers one question. Switching keeps the filters.

**Orbit: is the fleet healthy?** It states the worst problem in a sentence and shows the share of devices reporting.

![Orbit view](docs/images/app/03-orbit.jpg)

**Ledger: what is near a limit?** It shows when a limit was first crossed and how far past it things are.

![Ledger view](docs/images/app/04-ledger.jpg)

**Topology: which group is it?** It splits the fleet by region, model and firmware, coloured by health.

![Topology view](docs/images/app/05-topology.jpg)

**Board: just the panels.** This is the view in the first picture above.

### From the fleet to one device

Choose a device and every chart is redrawn for it. "Back to fleet" returns.

<details>
<summary>Device and tablet screens (2)</summary>

**One device.** The same dashboard, now for a single scooter.

![The dashboard for one device](docs/images/app/12-device-view.jpg)

**On a tablet.** The menu shrinks to icons and the panels keep their full values.

![The dashboard on a tablet](docs/images/app/18-tablet.jpg)

</details>

### Map

The map groups nearby trucks, colours them by a reading, and can play back their movement. Selecting a truck leads to its own dashboard.

![National Freight: 300 simulated trucks, one selected](docs/images/app/11-map.jpg)

## The assistant

The user types in ordinary words. The assistant can create a chart, change it, answer a question, explain a panel, or move the dashboard to another fleet or time range.

**Nothing is added until the user agrees.** Here "pack voltage for the last 6 hours" was followed by "by model".

![A chart preview, changed by a follow-up message](docs/images/app/19-assistant-preview.jpg)

**Answers name the devices behind them.** They also say how many silent devices were left out.

![An answer listing the five hottest batteries](docs/images/app/20-assistant-answer.jpg)

**The AI model never supplies a number.** It only works out what the user is asking for; the application finds the data and calculates every figure. The model is optional: without one, built-in matching understands a narrower range of wording. All pictures here use built-in matching.

<details>
<summary>More assistant screens (3)</summary>

**It asks instead of guessing.** "Show me temperature" could mean three different readings.

![The assistant asks which temperature was meant](docs/images/app/21-assistant-clarify.jpg)

**Investigate a panel.** A written summary of the trend, limits crossed and unusual values.

![A panel explained in words](docs/images/app/22-assistant-investigate.jpg)

**Deleting needs a click.** A typed message alone never deletes, and Undo brings the panel back.

![Confirmation before deleting a panel](docs/images/app/23-assistant-delete.jpg)

</details>

## When something goes wrong

Failures are designed screens, not afterthoughts. Each one says what happened and what to do next.

| Situation | What the user sees |
| --- | --- |
| A device stopped reporting | Grey, dotted chart with "stale" and the age of the last reading |
| Nothing to show | Which of three reasons applies, and a way forward where there is one |
| A panel failed | The reason, a reference number for support, and Retry |
| A refresh failed | The earlier figures stay, marked with the time they are from |
| The server is unavailable | A full page with Try again, never old figures shown as current |
| The session ended | A sign-in box over the page; the unsaved change is kept and then saved |
| The address is wrong | A "page not found" screen with a way back |
| A screen crashed | An error page instead of a blank window |

**A silent device is never drawn as live.**

![A device that stopped reporting 12 minutes ago](docs/images/app/24-stale.jpg)

**A failed panel says why and offers Retry.**

![Panels while the server is unavailable](docs/images/app/28-panel-error.jpg)

**The server is unavailable at start-up.**

![The server-unavailable page](docs/images/app/31-server-unavailable.jpg)

**Page not found.**

![The page-not-found screen](docs/images/app/30-not-found.jpg)

<details>
<summary>More error and data-state screens (7)</summary>

**Refresh failed.** The last good figures stay on screen, with the time they are from.

![Panels showing dated figures after a failed refresh](docs/images/app/29-refresh-failed.jpg)

**Session ended.** The deleted panel is still waiting to be saved, and is saved after signing in.

![The sign-in box shown when a session ends](docs/images/app/32-session-ended.jpg)

**Loading.** Placeholders while the data is on its way.

![Panels loading](docs/images/app/25-loading.jpg)

**Empty: no readings in this time range.** Offers a wider range. Shown with the app's demo control.

![Panels with no readings in the time range](docs/images/app/26-empty-window.jpg)

**Empty: this fleet does not send this reading.** Truck charts on a scooter fleet.

![Panels whose reading this fleet does not send](docs/images/app/27-empty-stream.jpg)

**Wrong email or password.** It does not reveal which emails have accounts.

![Sign-in refused](docs/images/app/33-sign-in-refused.jpg)

**Account disabled.** Shown only after the correct password.

![Sign-in refused for a disabled account](docs/images/app/37-account-disabled.jpg)

</details>

## Users and access

There are two roles, Admin and User. Only an admin can create accounts. The server checks every admin action and records it in a history.

![The Users screen, with accounts and history](docs/images/app/34-users.jpg)

<details>
<summary>Adding a user (2)</summary>

**Add a user.** The temporary password is shown once, for the admin to pass on.

![A new user's temporary password](docs/images/app/35-add-user.jpg)

**First sign-in.** The user must choose their own password before anything else opens.

![The Choose your password screen](docs/images/app/36-choose-password.jpg)

</details>

## How it is built

![System diagram: browser, server functions, database and optional AI model](docs/images/diagrams/01-system-context.png)

| Part | Choice |
| --- | --- |
| Application | React 19 and TypeScript, built with Vite |
| Charts | uPlot for time series; the other charts are hand-written |
| Server | Six small functions on Vercel |
| Database | Postgres on Neon |
| AI model | Optional, through OpenRouter or Anthropic; the key stays on the server |
| Running cost | Designed to fit the free plans of Vercel and Neon |

**Quality checks.** More than 2,000 unit and component tests, and more than 90 browser tests that use the app as a person would. The same checks run on every pull request.

**Security.** Passwords are stored hashed, and sessions end after 2 hours, or 15 minutes without activity. Device IDs are removed from anything sent to an AI model, and readings are never sent.

## Scope of this proof of concept

- Telemetry is simulated, so it says nothing yet about speed or cost with real devices.
- Every user sees every fleet; access per customer is not built. The simulated readings can be requested without signing in.
- With 24 panels open, drawing is slower than the target set for it.

The full list is under [Known gaps](docs/development.md#known-gaps). A [proposed production design](docs/architecture.md#11-proposed-production-architecture-not-built) for 100,000 devices is written but not built.

## Run it and read more

```powershell
npm install
npm run dev        # http://localhost:5173, with its own local database
```

Needs Node 20.19+ or 22.12+. Choose "Try the demo" to look around.

| Document | For |
| --- | --- |
| [docs/overview.html](docs/overview.html) | This document as one page for presenting; download it and open it in a browser |
| [Development guide](docs/development.md) | Setup, decisions, performance, deployment, tests |
| [Architecture](docs/architecture.md) | How the parts fit together |
| [How AI works](docs/how-ai-works.md) | What the assistant does, and what a model receives |
