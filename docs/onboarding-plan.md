# Plan: helping users learn the whole application

**Status:** all four phases implemented. Section 2 describes the app before
this work. Two details differ from the plan: chart types have a section of their
own in Help, and on a screen too narrow for both, "Show me" closes Help so the
control is not covered. The user watching in section 7 is still to be done.

## 1. Goal

Without outside help, on a tablet or a desktop, a user can:

1. Understand what they are looking at, and whether anything needs attention.
2. Move around: project, device, region, time range, dashboard, view.
3. Ask for a panel or an answer, and add, change, move and remove panels.
4. Find the features that are not visible on the screen.

## 2. Everything the app does, and how a user finds it today

**Easy** = labelled and on screen. **Partial** = visible, but its purpose is not
explained. **Hidden** = nothing on screen points to it.

### Finding your way

| Feature | Found today |
| --- | --- |
| Project, device and time range | Easy |
| Region filter (only in projects with more than one region) | Partial: it appears and disappears with no reason given |
| Dashboard switcher; opening one also changes the project | Partial: the project change is a surprise |
| Four views (Orbit, Ledger, Topology, Board) of the same panels, each with its own layout | Partial: names do not say what each is for |
| One-device mode: open it by clicking a device in a table or on the map | Partial |
| The address holds project, device, range and view, so it can be bookmarked or sent | Hidden |
| Command list, `Ctrl K` | Partial: "for commands" does not say what it can do |
| Live updates: pause and resume | Easy |

### Reading the data

| Feature | Found today |
| --- | --- |
| Red and amber limits | Partial |
| "59 silent": devices left out of the figures | Partial: the reason is in a tooltip, which touch screens do not show |
| Expand a panel to see its measure, limits, scope and freshness | Partial: an icon with no sign that details are there |
| Circled points on a line chart mean unusual values | Hidden |
| Map playback, find a device, `Ctrl` + wheel to zoom | Partial; the zoom shortcut is hidden |
| Topology: select a group to see its health, then its devices | Partial |

### Asking the assistant

| Feature | Found today |
| --- | --- |
| Describe a panel, preview it, then add it | Easy |
| Ask a question about the data | Partial |
| Refine by follow-up: "by region", "make it a bar chart" | Partial |
| Move the dashboard by typing: "last 7 days", "open Truck Operations" | Partial: mentioned only once the chat is open |
| Delete a panel by asking, with undo | Partial: same |
| Investigate a panel | Partial: with a mouse, it appears only on hover |
| Past conversations: reopen, rename, delete | Partial |

### Changing panels

| Feature | Found today |
| --- | --- |
| Edit, duplicate, remove, delete in the three-dots menu | Easy |
| Edits show live and `Esc` undoes them | Easy: the editor says so |
| Drag by the header | Hidden |
| Resize from the corner | Partial |
| Move and resize by keyboard: `Space`, arrows, `Shift` + arrows | Hidden, and the tooltip leaves out `Space` |
| Bring back a panel removed from a view | Partial: the list is below the last panel |
| Reset a dashboard to how it started | Hidden: only in the command list |
| Moving and resizing are off on narrow screens | Hidden: nothing says so |

## 3. Problems to fix before explaining anything

Help text should not paper over these.

1. **Deleting from the three-dots menu is immediate and cannot be undone.** Asking
   the assistant to delete the same panel offers Undo. The README says both are
   reversible. The restore function already exists; the menu does not use it.
2. **The resize tooltip is wrong for keyboard users.** It says to press `Shift`
   with the arrows, but `Space` must come first.
3. **Reset has no confirmation.** It replaces the dashboard with its original
   version, so every panel the user added or changed there is lost at once.

## 4. What to build

Four layers, from always there to only when asked.

### Phase 1: fix the problems above

Undo after delete, the corrected tooltip, and Undo after reset.

### Phase 2: Help, covering the whole app

A **Help** button in the sidebar, also in the command list, opening a side panel
that leaves the dashboard visible. It is searchable and has five sections:

| Section | Covers |
| --- | --- |
| Start here | Three first tasks, each with a "Show me" button |
| Finding your way | Everything in the first table |
| Reading the data | Limits, silent devices, stale data, unusual points, each chart type |
| Asking | Example questions and requests for the current project |
| Changing panels | Every action, with mouse, touch and keyboard ways |

- **"Show me"** closes nothing and changes no data: it scrolls to the control and
  outlines it.
- **Keyboard shortcuts** have their own list, also opened with `?` when the user
  is not typing.
- **Demo tools** (forced errors, speed test) are listed separately, so they are
  not mistaken for product features.

### Phase 3: hints where the question arises

- One line under each view name saying what it is best for.
- Tap or click on "59 silent" to read why, not only a tooltip.
- In the expanded panel, add "How to read this chart" above the details it has.
- A key for the circled points on line charts.
- A visible drag handle on touch screens wide enough to allow moving, and a note
  on narrow ones that layout is changed on a larger screen.
- A line under **Remove from this view** and **Delete** saying how they differ.

### Phase 4: first visit and gradual discovery

- **First visit:** three short cards (ask, read, change), then a link to Help.
  Shown once per browser, and can be skipped.
- **Later tips:** at most one per visit, only for a feature the user has not used,
  shown when it is useful. Example: after changing the range by hand several
  times, "You can also type 'last 7 days'". Tips can be turned off for good.

## 5. How it stays correct

Help text goes out of date silently, so:

- Help topics live in one typed list. A test fails if a chart type, a view or a
  command has no topic.
- Every "Show me" target is checked by a browser test, so a renamed or removed
  control fails the build.
- Descriptions of limits and scope are read from the panel, never retyped.

No new dependency, no network call, and no AI-written help.

## 6. Tests

| Phase | Component | Browser |
| --- | --- | --- |
| 1 | Undo after delete and reset, tooltip text | Delete, then undo, in two views |
| 2 | Search, sections, focus and `Esc`, `?` ignored while typing | Open Help, use every "Show me" |
| 3 | Each hint is present and named | Tap "silent" at tablet width |
| 4 | Shown once, skipped, turned off | First sign-in shows it; reload does not |

The shared sign-in helper marks the first visit as seen, so unrelated tests are
not covered by it.

## 7. How we will know it works

Watch two or three service engineers, on a tablet, try the four goals without
help. There is no backend, so usage cannot be measured remotely.

## 8. Not included

A forced step-by-step tour, videos and a separate documentation website. The
Share and Auto-fit buttons are switched off, so Help does not mention them.

## 9. Questions

| # | Question | Suggestion |
| --- | --- | --- |
| 1 | Which phases? | 1 and 2 first: they cover the whole app |
| 2 | Show demo tools in Help? | Yes, in their own section |
| 3 | Include later tips (phase 4)? | Decide after watching users |
| 4 | English only? | Yes |
