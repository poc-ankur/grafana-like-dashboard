# ADR 0009: A backend on Vercel functions and Neon Postgres

- **Status:** accepted
- **Date:** 2026-12-25
- **Deciders:** product owner (approved in chat), from the backend data plan

## Context

Every figure was generated in the browser, sign-in was a mock and saved work
lived in one browser. The POC needs data served by a backend, at no running
cost (free GitHub and Vercel Hobby accounts).

## Decision

1. **Vercel functions in `api/`, same repository, TypeScript.** `catalog`,
   `query`, `auth`, `workspace`, `health` and the existing `assistant`. The
   query engine moved from a Web Worker to `api/_lib/engine/`.
2. **Neon Postgres** holds projects, devices, streams, routes, rollouts, users,
   sessions and each user's documents. Readings are still computed, on request,
   from the devices in the database; they are not stored.
3. **Two new dependencies:** `@neondatabase/serverless` (HTTP driver) and, for
   development and tests only, `@electric-sql/pglite` (Postgres in the process,
   so no cloud database is needed to work on the app).
4. **The catalog is loaded once per page** into the existing registries, so
   callers stay synchronous.
5. **A query answer depends only on the catalog and the request.** Window ends
   are floored to 30 seconds, so answers can be cached and shared.
6. **Email and password**, scrypt hashes, an HttpOnly session cookie. A demo
   button creates a private workspace that is deleted after seven days.
7. **Saved work is one JSON document per user and kind**, with a revision, so
   the existing schemas and migrations still apply. A document that could not be
   read is never written.
8. **Numbered migrations**, each in a transaction and recorded. The database
   checks what it can of the catalog JSON; the server validates the rest and keeps
   the last good copy if an edit makes it unusable.
9. **Stream fields are stored as JSON** on the stream row, not in their own table.

## Consequences

- `CLAUDE.md`'s "no backend" rule is replaced.
- The app no longer works without its server. It says so; it shows no stand-in data.
- Free-plan limits apply. The database sleeps when idle, so a first request is slow.
- Hidden tabs do not refresh, to stay within those limits.
- There is no self-service password reset; the owner runs
  `npm run db:reset-password -- <email>`.
- Guide progress stays in the browser.
