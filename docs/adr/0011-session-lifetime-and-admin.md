# ADR 0011: Short sessions, and one admin role

**Date:** 26 December 2026 · **Status:** accepted

## Decision

- A session ends 2 hours after sign-in, or after 15 minutes without use, for every
  account and demo. "Keep me signed in" is removed. The cookie has `Max-Age=7200`;
  both limits are enforced by the server.
- "Use" is a person's input, reported by the browser at most once a minute. Panel
  refreshes do not count.
- `users.role` is `user` or `admin`. An admin can list accounts and give one a
  temporary password. No new endpoint: these are actions on `/api/auth`.
- Setup creates `admin@byteprism.com` with the password `admin` if the address is
  free, and never changes it afterwards. The owner chose a fixed first password
  with no forced change.

## Consequences

- Until that password is changed, anyone who knows it can reset any account.
- A dashboard left on a wall display is signed out after 15 minutes.
- When a session ends, the page stays on screen behind the sign-in dialog
  (ADR 0010); closing the dialog leaves the last readings visible.
