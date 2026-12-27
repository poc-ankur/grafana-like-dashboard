# ADR 0010: One API error format and one browser request function

- **Status:** accepted
- **Date:** 2026-12-26
- **Deciders:** product owner (approved in chat), from the [error handling plan](../api-error-handling-plan.md)

## Context

Five files in the browser called `fetch` and each decided what a failure meant.
The server sent 503 for bugs and outages alike. The results were wrong messages,
an unsaved change dropped when a session ended, and an assistant switched off
until reload by a brief outage.

## Decision

1. **Every refusal is `{ error, code, ref? }`.** `code` is stable and is what the
   browser acts on. `ref` comes with 5xx only and is on the matching log line. The
   cause goes to the log and never into the reply.
2. **500 is a bug, 503 is an outage.** `api/_lib/db.ts` decides which a database
   error is. If unsure, it is a bug.
3. **`src/shared/api/request.ts` is the only place that calls `fetch`.** It returns
   data or a typed error and never throws. An architecture test checks this.
4. **Reads are tried twice** on 502, 503, 504 or no network. Writes are sent once.
5. **An ended session keeps the page.** The refused save is held, and sent after
   the same user signs in. The email is fixed, so nobody else can save over it.
6. **Wording lives in one file.** A heading may joke; the body states facts.

## Consequences

- A new endpoint uses `refuse` and `fault` from `api/_lib/http.ts`.
- A new kind of failure needs a line in `errorCopy.ts`, or it does not compile.
- During an outage each read costs two requests.
- A demo has no password, so a demo whose session ends loses its last change.
  The dialog says so.
