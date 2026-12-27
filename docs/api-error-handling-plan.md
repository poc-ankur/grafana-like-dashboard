# Plan: one way to handle API errors

**Date:** 26 December 2026 · **Status:** built ([ADR 0010](adr/0010-api-error-format.md))

## 1. Summary

Five files in the browser call `fetch` and each decides for itself what a failure
means. Most reduce every failure to "it did not work". This plan adds one request
function that turns any failure into one typed error, and one set of rules for
where that error is shown.

No new dependency, no new endpoint and no `PanelSpec` change.

### Decisions already made

1. **Expired session:** the dashboard stays on screen and a dialog asks the user to
   sign in. The unsaved change is then saved.
2. **Server too:** 500 means a bug, 503 means the database is unavailable, and every
   endpoint uses one error format.
3. **Retry:** reads are retried once. Saves, sign-in and assistant messages are never
   repeated automatically.
4. **Wording:** plain facts in a witty tone, with a short reference on 5xx errors that
   matches the server log.

## 2. What is wrong today

| # | Finding | Where |
| --- | --- | --- |
| 1 | Every unexpected server failure is sent as 503, so a bug looks like an outage | `api/_lib/http.ts` |
| 2 | A 401 while saving shows "your next change will try again", which cannot work, and the unsaved value is dropped | `src/shared/storage/workspace.ts` |
| 3 | A brief catalog outage answers 503, which the app reads as "no model set up", so the assistant's model stays off until reload | `api/assistant.ts`, `src/features/ai/data/modelStatus.ts` |
| 4 | If saved conversations cannot be read, the assistant shows an empty history, as if there were none | `src/features/ai/data/conversationStorage.ts` |
| 5 | If the backup cannot be fetched, the notice says "No backup was found" | `src/features/dashboards/data/persistence.ts` |
| 6 | One save status covers all documents, so saving a preference clears the warning about an unsaved dashboard | `src/shared/storage/workspace.ts` |
| 7 | Sign-in answers every 5xx with "The server could not be reached", even when it was reached | `src/features/auth/data/authStore.ts` |

Items 2 to 6 are bugs. Each gets a failing test before its fix.

## 3. Design

### Server: one error format

```json
{ "error": "unavailable", "code": "db_unavailable", "ref": "7f3a91c2" }
```

- `error` stays a string, so current readers keep working. `code` is new and stable.
  `ref` is present on 5xx only and is written on the matching log line.
- `guarded()` sends **503** when the database is not configured or cannot be reached,
  and **500** for anything else. The response never includes the cause.
- `api/assistant.ts` uses the shared helper. "No key" becomes `not_configured`, and
  only that code (or a 404) turns the model off. It keeps 502 and 504 for the model
  service.

### Browser: `src/shared/api/`

| File | Job |
| --- | --- |
| `apiError.ts` | The `ApiError` type and a pure function from status and body to error |
| `request.ts` | The only place that calls `fetch`: JSON, timeout, cancel, one retry for reads |
| `errorCopy.ts` | All the wording, by kind of error |
| `sessionStatus.ts` | Whether the session has expired. Many 401s at once open one dialog |

`request()` returns `{ ok: true, data }` or `{ ok: false, error }`, so a caller cannot
forget the failure case. Cancelled requests are not errors and are never shown.

A read is retried once, after a short random wait, on 502, 503, 504 or no network. It
is not retried on 500 or after a timeout. For panels, both tries fit inside the
existing 15 second limit and use the same queue slot.

An architecture test will fail if anything outside `shared/api/` calls `fetch`.

### Where each error appears

| Error | Loading a page | Loading a panel | Saving | Sign-in form |
| --- | --- | --- | --- | --- |
| **400, 413** | Error page | In the panel | Banner | In the form |
| **401** | Error page with the sign-in dialog | Not used: readings are public | Sign-in dialog | "Email or password is wrong" |
| **403** | Error page | In the panel | Banner | In the form |
| **404, 405** | Error page | In the panel | Banner | In the form |
| **409** | Not used | Not used | Banner with Reload (exists) | "Already has an account" |
| **429** | Error page | In the panel | Banner | In the form |
| **500, 502, 503, 504** | Error page with Try again | In the panel with Retry | Banner | In the form |
| **No network, timeout** | Error page with Try again | In the panel with Retry | Banner | In the form |

- **Page:** `Unreachable` is rebuilt on the existing `ErrorPage`, with new kinds.
- **Panel:** if older data is on screen it stays, marked "Couldn't refresh", as today.
- **Toast:** for background failures with no place of their own: conversations not
  loaded, preferences not saved, backup not fetched. It uses the existing `Toast`. One
  message shows at a time: undo first, then errors, then tips.
- **Assistant messages:** no error is shown. Built-in matching answers, as today.
- **Sign out:** keeps its message in the sidebar.

### The sign-in dialog

- The email is filled in and cannot be changed. Otherwise a second person could sign in
  and save the first person's dashboard to their own account.
- After sign-in, held changes are saved. If the document changed elsewhere meanwhile,
  the existing 409 banner appears.
- **Demo guests have no password**, so they cannot sign back in, and their workspace is
  deleted. Their dialog says the demo has ended and offers a new one or an account.
  Their unsaved change is lost, and the dialog says so.
- It can be closed. A banner then says changes are not being saved, with a Sign in button.

### Wording

The heading may joke. The next sentence states what happened and what to do. No joke
about lost work, and no claim the app cannot check, such as "our team has been told".

| Error | Heading | Body |
| --- | --- | --- |
| 401 | Your session has parked itself. | Sign in again to save your latest change. |
| 403 | This gate stays shut. | The server refused this request. Reload the page and try again. |
| 429 | Easy on the accelerator. | Too many requests. Wait a few minutes, then try again. |
| 500 | We blew a fuse. | Something broke on the server. Try again. Ref 7f3a91c2 |
| 502, 504 | Lost in transit. | A service we depend on did not answer properly. Try again. |
| 503 | The server is on charge. | It is unavailable right now. Try again in a moment. Ref 7f3a91c2 |
| No network | No signal. | The server could not be reached. Check your connection and try again. |

Panels show a short form, because twenty panels can fail at once.

## 4. Steps

Each step ends with its tests passing.

1. **Server format.** `api/_lib/http.ts`, all endpoints, the dev server's own 500, and
   the e2e "no model" stub.
   *Tests:* 500 against 503, `ref` matches the log, no cause leaks, a catalog outage
   does not turn the assistant off.
2. **Request function.** `src/shared/api/`.
   *Tests:* every status above, HTML instead of JSON, timeout, cancel, retry once for
   reads and never for writes.
3. **Move the callers.** Catalog, queries, sign-in, workspace, assistant. Then add the
   architecture test.
   *Tests:* existing suites, plus findings 3 and 7.
4. **Page, panel and form.** New `ErrorPage` kinds, panel wording, sign-in messages.
   *Tests:* role and accessible name for each, and Retry works.
5. **Saving and session.** Save status per document, hold the change on a 401, the
   dialog, the closed-dialog banner.
   *Tests:* findings 2 and 6, one dialog for many 401s, email locked, guest path, focus
   held in the dialog and returned after.
6. **Toast.** Error toast and its order with undo and tips.
   *Tests:* findings 4 and 5.
7. **Journeys and documents.** One e2e run: the session expires, the user edits, signs
   in, and the edit survives a reload. Another: catalog down, then Try again. Add
   ADR 0010 for the error format, update `docs/architecture.md`, check both themes, and
   run `npm run verify`.

Steps 1 and 2 are independent. Step 3 needs both, and steps 4 to 6 need step 3.

## 5. Risks

| Risk | Handling |
| --- | --- |
| Retries add load during an outage | One retry, random wait, at most six panel requests at once |
| An outage is mistaken for a bug | Test the database driver's connection failure explicitly. If unsure, send 500 |
| Tests depend on current wording | `LoginPage`, `PanelShell` and two e2e specs change in the same step as the copy |
| This builds on uncommitted backend work | Commit that first, so this change can be reviewed alone |

## 6. Not included

Error reporting to an outside service, an offline mode, and self-service password reset.
