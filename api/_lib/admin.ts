/**
 * What an admin does to other people's accounts, and the record of it
 * (docs/adr/0012-user-management.md).
 *
 * Each action is one statement: the check that the caller is still an active
 * admin, the change, the end of the user's sessions and the history entry happen
 * together or not at all. Every active admin row is locked first, so two admins
 * demoting each other at once take turns, and the second finds they are no
 * longer one. An admin can never act on themselves, so one always remains.
 */

import { hashPassword, IDLE_MINUTES, mustChangeFor, newPassword, normaliseEmail } from "./auth.js";
import type { Db } from "./db.js";

export const HISTORY_SHOWN = 100;
export const GUESTS_SHOWN = 500;

export type Role = "admin" | "user";
export type Status = "active" | "disabled" | "password_not_set";
export type AdminAction = "add" | "role" | "disable" | "enable" | "delete" | "reset";
/** "unchanged": it was already so. */
export type Outcome = "done" | "unchanged" | "missing" | "forbidden";

export interface Account {
  id: string;
  email: string;
  admin: boolean;
  status: Status;
  createdAt: string;
}

export interface AdminEvent {
  id: string;
  at: string;
  adminEmail: string;
  action: AdminAction;
  userEmail: string;
  role: Role | null;
}

export async function listAccounts(db: Db): Promise<Account[]> {
  const rows = await db.query<{ id: string; email: string; role: string; disabled: boolean; must_change_password: boolean; created_at: string | Date }>(
    "SELECT id, email, role, disabled_at IS NOT NULL AS disabled, must_change_password, created_at FROM users WHERE NOT is_guest ORDER BY email LIMIT 500",
  );
  return rows.map((r) => ({
    id: r.id,
    email: r.email,
    admin: r.role === "admin",
    status: r.disabled ? "disabled" : r.must_change_password ? "password_not_set" : "active",
    createdAt: new Date(r.created_at).toISOString(),
  }));
}

/** A demo workspace. It has no password, so once its session is over it cannot
 *  be opened again: that is what inactive means. */
export interface Guest {
  id: string;
  /** The random part of its made-up address. */
  name: string;
  active: boolean;
  createdAt: string;
}

/** Active ones first, then newest. `total` counts those past the limit too. */
export async function listGuests(db: Db): Promise<{ guests: Guest[]; total: number }> {
  const rows = await db.query<{ id: string; email: string; active: boolean; created_at: string | Date; total: number }>(
    `SELECT u.id, u.email, u.created_at, count(*) OVER ()::int AS total,
       u.expires_at > now() AND EXISTS (SELECT 1 FROM sessions s WHERE s.user_id = u.id AND s.expires_at > now()
         AND s.last_active_at > now() - ($1::int * interval '1 minute')) AS active
     FROM users u WHERE u.is_guest ORDER BY active DESC, u.created_at DESC LIMIT $2`,
    [IDLE_MINUTES, GUESTS_SHOWN],
  );
  return {
    guests: rows.map((r) => ({ id: r.id, name: r.email.split("@")[0]!.replace(/^guest-/, ""), active: r.active, createdAt: new Date(r.created_at).toISOString() })),
    total: rows[0]?.total ?? 0,
  };
}

export async function listHistory(db: Db): Promise<AdminEvent[]> {
  const rows = await db.query<{ id: string | number; at: string | Date; admin_email: string; action: AdminAction; user_email: string; role: Role | null }>(
    "SELECT id, at, admin_email, action, user_email, role FROM admin_events ORDER BY id DESC LIMIT $1",
    [HISTORY_SHOWN],
  );
  return rows.map((r) => ({
    id: String(r.id),
    at: new Date(r.at).toISOString(),
    adminEmail: r.admin_email,
    action: r.action,
    userEmail: r.user_email,
    role: r.role,
  }));
}

/** $1 is the acting admin. `actor.email` is null once they are not one. The
 *  aggregate makes every admin row get locked, not only the first that matches. */
const AS_ADMIN = `WITH admins AS MATERIALIZED (
    SELECT id, email FROM users WHERE role = 'admin' AND disabled_at IS NULL ORDER BY id FOR UPDATE),
  actor AS (SELECT min(email) AS email FROM admins WHERE id = $1::uuid)`;

const logged = (action: string, role = "NULL") =>
  `logged AS (INSERT INTO admin_events (admin_email, action, user_email, role)
     SELECT actor.email, ${action}, changed.email, ${role} FROM actor, changed)`;

/** The account acted on: never a demo, and never the admin's own. */
const TARGET = "actor.email IS NOT NULL AND u.id = $2::uuid AND u.id <> $1::uuid AND NOT u.is_guest";

/** Why nothing was changed. */
async function nothing(db: Db, actorId: string, userId: string): Promise<Outcome> {
  const [row] = await db.query<{ target: boolean; actor: boolean }>(
    `SELECT EXISTS (SELECT 1 FROM users WHERE id = $2 AND NOT is_guest) AS target,
       EXISTS (SELECT 1 FROM users WHERE id = $1 AND role = 'admin' AND disabled_at IS NULL) AS actor`,
    [actorId, userId],
  );
  if (!row?.actor) return "forbidden";
  return row.target ? "unchanged" : "missing";
}

async function act(db: Db, actorId: string, userId: string, sql: string, params: unknown[] = []): Promise<Outcome> {
  const rows = await db.query(sql, [actorId, userId, ...params]);
  return rows.length ? "done" : nothing(db, actorId, userId);
}

/** "taken" when the address has an account already. */
export async function addUser(db: Db, actorId: string, email: string, role: Role): Promise<{ password: string } | "taken" | "forbidden"> {
  const password = newPassword();
  const address = normaliseEmail(email);
  const rows = await db.query(
    `${AS_ADMIN},
     changed AS (INSERT INTO users (email, password_hash, role, must_change_password)
       SELECT $2::text, $3::text, $4::text, $5::boolean FROM actor WHERE actor.email IS NOT NULL
       ON CONFLICT (email) DO NOTHING RETURNING email),
     ${logged("'add'", "$4::text")}
     SELECT email FROM changed`,
    [actorId, address, await hashPassword(password), role, mustChangeFor(address)],
  );
  if (rows.length) return { password };
  const [found] = await db.query("SELECT 1 FROM users WHERE email = $1", [address]);
  return found ? "taken" : "forbidden";
}

export function setRole(db: Db, actorId: string, userId: string, role: Role): Promise<Outcome> {
  return act(
    db,
    actorId,
    userId,
    `${AS_ADMIN},
     changed AS (UPDATE users u SET role = $3::text FROM actor WHERE ${TARGET} AND u.role <> $3::text RETURNING u.email),
     ${logged("'role'", "$3::text")}
     SELECT email FROM changed`,
    [role],
  );
}

export function setDisabled(db: Db, actorId: string, userId: string, disabled: boolean): Promise<Outcome> {
  return act(
    db,
    actorId,
    userId,
    `${AS_ADMIN},
     changed AS (UPDATE users u SET disabled_at = CASE WHEN $3::boolean THEN now() END FROM actor
       WHERE ${TARGET} AND (u.disabled_at IS NULL) = $3::boolean RETURNING u.id, u.email),
     ended AS (DELETE FROM sessions WHERE user_id IN (SELECT id FROM changed)),
     ${logged("CASE WHEN $3::boolean THEN 'disable' ELSE 'enable' END")}
     SELECT email FROM changed`,
    [disabled],
  );
}

/** Their sessions, dashboards and chats go with the account (foreign keys). */
export function deleteUser(db: Db, actorId: string, userId: string): Promise<Outcome> {
  return act(
    db,
    actorId,
    userId,
    `${AS_ADMIN},
     changed AS (DELETE FROM users u USING actor WHERE ${TARGET} RETURNING u.email),
     ${logged("'delete'")}
     SELECT email FROM changed`,
  );
}

export async function resetUser(db: Db, actorId: string, userId: string): Promise<{ password: string } | Exclude<Outcome, "done">> {
  const password = newPassword();
  const [target] = await db.query<{ email: string }>("SELECT email FROM users WHERE id = $1 AND NOT is_guest", [userId]);
  const outcome = await act(
    db,
    actorId,
    userId,
    `${AS_ADMIN},
     changed AS (UPDATE users u SET password_hash = $3::text, must_change_password = $4::boolean FROM actor
       WHERE ${TARGET} RETURNING u.id, u.email),
     ended AS (DELETE FROM sessions WHERE user_id IN (SELECT id FROM changed)),
     ${logged("'reset'")}
     SELECT email FROM changed`,
    [await hashPassword(password), mustChangeFor(target?.email ?? "")],
  );
  return outcome === "done" ? { password } : outcome;
}
