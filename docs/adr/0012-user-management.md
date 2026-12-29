# ADR 0012: Only an admin creates accounts

**Date:** 29 December 2026 · **Status:** accepted · amends [0011](0011-session-lifetime-and-admin.md)

## Decision

- Sign-up is removed from the page and the server. An admin adds, changes the role
  of, disables, enables, deletes and resets accounts, as actions on `/api/auth`.
  No new endpoint, dependency, service or cost. "Try the demo" stays.
- A new or reset account gets a temporary password, shown once to the admin. It
  does not expire. Until it is replaced, the server refuses the user's saved
  documents and every admin action. This covers the command-line reset too.
  `admin@byteprism.com` is the one exception and is never forced to change.
- Disabling, deleting or resetting ends the user's sessions.
- An admin cannot act on their own account. Each action is one SQL statement that
  locks the active admin rows, checks the caller is still among them, makes the
  change and writes the history entry. So one active admin always remains, and
  neither a change nor its record can exist alone.
- Demo guests are listed on the Users screen, apart from accounts, and cannot be
  acted on. One is active while its session lasts.
- `admin_events` stores email addresses as text, so history outlives an account.
  The latest 100 entries are shown; all are kept.
- Setup creates `admin@byteprism.com` only when there is no admin at all.

## Consequences

- Migration 5 (`npm run db:setup`) must be applied before this code is deployed:
  the server reads the new columns on every request with a session.
- Whoever knows the seeded `admin` password can now delete every user. Change it
  before the app is online.
- The tests run on PGlite, which has one connection. They show that the second of
  two opposing demotions is refused, not that Postgres row locks behave under
  real concurrency.
- Deleted users' addresses remain in the history.
