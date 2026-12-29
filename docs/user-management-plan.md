# Plan: user management

**Date:** 29 December 2026 · **Status:** built

## 1. Summary

The admin decides who gets in. Sign-up is closed, and the admin can add users, change
their role, disable, delete and reset them from the Users screen. Each of those actions
is recorded and shown there.

No new dependency, service, endpoint or cost. It adds one database migration.

## 2. Decisions already made

| Topic | Decision |
| --- | --- |
| Joining | Only an admin creates accounts. "Create an account" is removed |
| Roles | Admin and User, as today |
| Fleets | Every user sees all fleets. Readings stay public, as today |
| Admin actions | Add, change role, disable and enable, delete, reset password |
| Temporary password | The user must replace it at first sign-in |
| Delivery | Shown once to the admin, who passes it on. No email service |
| Demo | "Try the demo" stays |
| History | Recorded and shown on the Users screen |
| `admin@byteprism.com` | Keeps its first password, with no forced change |

## 3. What exists and what is missing

| Already built | To build |
| --- | --- |
| Sign-in, 2 hour sessions, 15 minute idle limit | Closing sign-up |
| Admin role, checked by the server | Changing a role |
| Users screen with a list and password reset | Add, disable, enable, delete, search, history |
| Change password screen | Requiring a change after a temporary password |

## 4. What people will see

**Admin, on the Users screen**

- **Add user:** enter an email and pick a role. The temporary password appears once, with
  a Copy button.
- **List:** email, role, status (Active, Disabled, Password not set yet) and creation
  date, with a search box.
- **Actions on each user:** change role, reset password, disable or enable, delete.
- **History:** who did what to whom, and when, newest first.

**User**

- **First sign-in:** only the "Choose your password" screen, until it is done.
- **Disabled:** "This account is disabled. Contact your admin." It is shown only after
  the correct password, so it does not reveal which emails have accounts.
- **Login page:** no "Create an account". The demo and the "Forgot your password?" note
  stay, and the note points to the admin.

## 5. Rules the server enforces

1. Every admin action checks the role again on the server. Hiding a button is not enough.
2. Sign-up is removed from the server, not only from the page.
3. A user with a temporary password can only change it or sign out. Loading or saving
   their dashboards is refused until then.
4. Disabling, deleting or resetting a user ends all their sessions.
5. There is always at least one active admin, even if two admins demote each other at the
   same moment.
6. An action and its history entry are saved together, so neither can exist alone.
7. History never contains a password.

## 6. Database: migration 5

| Table | Change |
| --- | --- |
| `users` | Add `disabled_at` (empty means active) and `must_change_password` |
| `admin_events` (new) | Time, admin's email, action, user's email, and the new role where relevant |

`admin_events` stores emails as text, not links to `users`, so the history survives when
an account is deleted. Deleting a user already removes their sessions, dashboards and
chats through the existing foreign keys.

**One existing behaviour must change.** `npm run db:setup` creates `admin@byteprism.com`
with the password `admin` whenever that account is missing. If you delete it on purpose,
the next setup would quietly bring it back. Setup will create it only when there is no
admin at all.

## 7. API

All of these are actions on the existing `/api/auth`.

| Action | Who | Does |
| --- | --- | --- |
| `GET users` (exists) | Admin | Adds status to each account |
| `GET history` | Admin | Lists recent admin actions |
| `add-user` | Admin | Creates an account, returns the temporary password once |
| `set-role` | Admin | Makes a user an admin, or removes it |
| `set-disabled` | Admin | Disables or enables |
| `delete-user` | Admin | Deletes permanently |
| `reset-password` (exists) | Admin | Now requires a new password at next sign-in |
| `password` (exists) | User | Also clears that requirement |
| `signup` | None | Removed |

## 8. Build order

Each phase ships with its tests and leaves the app working.

| Phase | Work | Done when |
| --- | --- | --- |
| **1. Server** | Migration 5, the actions, the rules, history, the setup change, ADR 0012 | API tests cover each rule in section 5, including the last-admin race |
| **2. First sign-in** | "Choose your password" screen and the disabled message | A temporary password cannot reach the dashboard by any address |
| **3. Users screen** | Add, role, disable, enable, delete, search, history | Every action works by keyboard, in light and dark, with loading, empty and error states |
| **4. Close sign-up** | Remove it from the page and server. Update the demo wording, tests and docs | A direct sign-up request is refused |
| **5. Release** | Run all checks, then migrate Neon after your approval | One browser test covers add, first sign-in, disable, enable and delete |

Sign-up closes in phase 4, after "Add user" works, so there is always a way to add
someone.

## 9. Details to confirm

You have not decided these. The plan uses the proposal unless you change it.

| # | Detail | Proposal |
| --- | --- | --- |
| 1 | Can an admin disable, delete or demote themselves? | No. Another admin has to do it |
| 2 | How is a delete confirmed? | The admin types the user's email |
| 3 | Do temporary passwords expire? | No. They work until used or reset |
| 4 | How much history is shown? | The latest 100 entries. All are kept in the database |

## 10. Known limits

- **The `admin` password matters more.** Whoever guesses it could now also delete every
  user. Change it before the app is online.
- **A disabled user's screen does not go blank at once.** Saving stops immediately and
  the sign-in dialog appears within about a minute of use, or 15 minutes if idle.
  Readings already on screen stay visible, because readings are public.
- **Deleting cannot be undone.** Disable is the reversible choice.
- **Deleted users' emails remain in the history.**

## 11. Not included

Per-fleet access, a Viewer role, shared dashboards, email, single sign-on, two-step
sign-in, and bulk import.
