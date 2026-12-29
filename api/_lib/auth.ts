/**
 * Accounts and sessions.
 *
 * Passwords are hashed with scrypt. A session is a random token held in an
 * HttpOnly cookie; only its hash is stored, so reading the database does not
 * give anyone a session. Attempts are counted in the database because a count
 * in memory is forgotten whenever a function restarts.
 */

import { createHash, randomBytes, scrypt as scryptCallback, timingSafeEqual } from "node:crypto";
import { isLocalDb, type Db } from "./db.js";

export const SESSION_COOKIE = "bp_session";
/** A session ends this long after sign-in, however busy it is kept... */
export const SESSION_HOURS = 2;
/** ...and sooner when nobody has touched the app for this long. */
export const IDLE_MINUTES = 15;
export const ADMIN_EMAIL = "admin@byteprism.com";
/** Chosen by the owner, and public: change it after the first sign-in. */
export const ADMIN_PASSWORD = "admin";
export const GUEST_DAYS = 7;
export const MIN_PASSWORD = 8;
export const MAX_PASSWORD = 200;

const DAY_MS = 86_400_000;
const KEY_LENGTH = 32;

export interface User {
  id: string;
  email: string;
  guest: boolean;
  admin: boolean;
  /** Signed in with a temporary password: may only replace it or sign out. */
  mustChangePassword: boolean;
}

interface UserRow {
  id: string;
  email: string;
  is_guest: boolean;
  role: string;
  must_change_password: boolean;
}

const toUser = (row: UserRow): User => ({
  id: row.id,
  email: row.email,
  guest: row.is_guest,
  admin: row.role === "admin",
  mustChangePassword: row.must_change_password,
});

function derive(password: string, salt: Buffer): Promise<Buffer> {
  return new Promise((resolve, reject) => scryptCallback(password, salt, KEY_LENGTH, (error, key) => (error ? reject(error) : resolve(key))));
}

export async function hashPassword(password: string): Promise<string> {
  const salt = randomBytes(16);
  return `scrypt$${salt.toString("base64")}$${(await derive(password, salt)).toString("base64")}`;
}

export async function verifyPassword(password: string, stored: string | null): Promise<boolean> {
  const [scheme, salt, hash] = (stored ?? "").split("$");
  if (scheme !== "scrypt" || !salt || !hash) {
    // As slow as a real check, so the reply time does not say whether an
    // account exists.
    await derive(password, randomBytes(16));
    return false;
  }
  const expected = Buffer.from(hash, "base64");
  const actual = await derive(password, Buffer.from(salt, "base64"));
  return expected.length === actual.length && timingSafeEqual(expected, actual);
}

const hashToken = (token: string) => createHash("sha256").update(token).digest("hex");

export const normaliseEmail = (email: string) => email.trim().toLowerCase();

export interface Limit {
  key: string;
  max: number;
  windowMs: number;
}

/** Counts this attempt and says whether it is within every limit. Counting and
 *  reading are one statement, so parallel requests cannot slip past. Limits are
 *  taken in order, narrowest first: a refused caller uses up no wider one. */
export async function allowAttempt(db: Db, limits: Limit[]): Promise<boolean> {
  await db.query("DELETE FROM rate_limits WHERE until < now()");
  for (const { key, max, windowMs } of limits) {
    const [row] = await db.query<{ count: number }>(
      `INSERT INTO rate_limits (key, count, until) VALUES ($1, 1, now() + ($2::int * interval '1 millisecond'))
       ON CONFLICT (key) DO UPDATE SET count = rate_limits.count + 1 RETURNING count`,
      [key, windowMs],
    );
    if ((row?.count ?? 0) > max) return false;
  }
  return true;
}

export function loginLimits(email: string, ip: string): Limit[] {
  return [
    { key: `login:${ip}:${email}`, max: 10, windowMs: 15 * 60_000 },
    { key: `login:${ip}`, max: 50, windowMs: 15 * 60_000 },
  ];
}

export function newAccountLimits(kind: "guest", ip: string): Limit[] {
  if (isLocalDb()) return [];
  return [
    { key: `${kind}:${ip}`, max: 10, windowMs: 3_600_000 },
    { key: `${kind}-day:${ip}`, max: 20, windowMs: DAY_MS },
    { key: kind, max: 200, windowMs: DAY_MS },
  ];
}

/** A private throwaway workspace. Expired ones are cleared away here, so no
 *  scheduled job (which would keep the database awake) is needed. */
export async function createGuest(db: Db): Promise<User> {
  await db.query("DELETE FROM users WHERE is_guest AND expires_at < now()");
  const [row] = await db.query<UserRow>(
    `INSERT INTO users (email, is_guest, expires_at) VALUES ($1, true, now() + ($2::int * interval '1 day')) RETURNING id, email, is_guest, role, must_change_password`,
    [`guest-${randomBytes(6).toString("hex")}@guest.invalid`, GUEST_DAYS],
  );
  return toUser(row!);
}

/** `disabled` is only known once the password is right, so it gives nothing away
 *  about which addresses have accounts. */
export async function checkCredentials(db: Db, email: string, password: string): Promise<(User & { disabled: boolean }) | null> {
  const [row] = await db.query<UserRow & { password_hash: string | null; disabled: boolean }>(
    `SELECT id, email, is_guest, role, must_change_password, password_hash, disabled_at IS NOT NULL AS disabled
     FROM users WHERE email = $1 AND NOT is_guest`,
    [normaliseEmail(email)],
  );
  const ok = await verifyPassword(password, row?.password_hash ?? null);
  return ok && row ? { ...toUser(row), disabled: row.disabled } : null;
}

export async function startSession(db: Db, userId: string): Promise<string> {
  const token = randomBytes(32).toString("base64url");
  await db.query("DELETE FROM sessions WHERE expires_at < now()");
  await db.query("INSERT INTO sessions (token_hash, user_id, expires_at) VALUES ($1, $2, now() + ($3::int * interval '1 hour'))", [
    hashToken(token),
    userId,
    SESSION_HOURS,
  ]);
  return token;
}

export function sessionToken(request: Request): string | null {
  const cookie = request.headers.get("cookie") ?? "";
  return new RegExp(`(?:^|;\\s*)${SESSION_COOKIE}=([A-Za-z0-9_-]+)`).exec(cookie)?.[1] ?? null;
}

export interface Session {
  user: User;
  /** How long it has left if nobody touches the app again. A duration, so the
   *  browser's clock does not matter. */
  endsInMs: number;
}

/** Null once the session is over, by age or by idleness. Reading it is not use:
 *  see touchSession. */
export async function readSession(db: Db, token: string | null): Promise<Session | null> {
  if (!token) return null;
  const [row] = await db.query<UserRow & { ends_in_ms: number }>(
    `SELECT u.id, u.email, u.is_guest, u.role, u.must_change_password,
       (EXTRACT(EPOCH FROM LEAST(s.expires_at, s.last_active_at + ($2::int * interval '1 minute')) - now()) * 1000)::int AS ends_in_ms
     FROM sessions s JOIN users u ON u.id = s.user_id
     WHERE s.token_hash = $1 AND s.expires_at > now() AND s.last_active_at > now() - ($2::int * interval '1 minute')
       AND (u.expires_at IS NULL OR u.expires_at > now()) AND u.disabled_at IS NULL`,
    [hashToken(token), IDLE_MINUTES],
  );
  return row ? { user: toUser(row), endsInMs: row.ends_in_ms } : null;
}

export async function sessionUser(db: Db, request: Request): Promise<User | null> {
  return (await readSession(db, sessionToken(request)))?.user ?? null;
}

/** A person used the app. A session already over stays over. */
export async function touchSession(db: Db, request: Request): Promise<Session | null> {
  const token = sessionToken(request);
  if (!token) return null;
  await db.query(
    `UPDATE sessions SET last_active_at = now()
     WHERE token_hash = $1 AND expires_at > now() AND last_active_at > now() - ($2::int * interval '1 minute')`,
    [hashToken(token), IDLE_MINUTES],
  );
  return readSession(db, token);
}

export async function endSession(db: Db, request: Request): Promise<void> {
  const token = sessionToken(request);
  if (token) await db.query("DELETE FROM sessions WHERE token_hash = $1", [hashToken(token)]);
}

/** The cookie lasts as long as a session can; zero removes it. */
export function sessionCookie(request: Request, token: string, maxAgeSec = SESSION_HOURS * 3_600): string {
  const protocol = request.headers.get("x-forwarded-proto") ?? new URL(request.url).protocol.replace(":", "");
  return [
    `${SESSION_COOKIE}=${token}`,
    "Path=/",
    "HttpOnly",
    "SameSite=Lax",
    protocol === "https" ? "Secure" : "",
    `Max-Age=${maxAgeSec}`,
  ]
    .filter(Boolean)
    .join("; ");
}

export const newPassword = () => randomBytes(12).toString("base64url");

/** A temporary password must be replaced at first sign-in. The seeded admin
 *  address is the one exception, as the owner chose (ADR 0012). */
export const mustChangeFor = (email: string) => normaliseEmail(email) !== ADMIN_EMAIL;

/** For the owner, from the command line: there is no email service to send a
 *  reset link with. */
export async function resetPassword(db: Db, email: string): Promise<string | null> {
  const password = newPassword();
  const [row] = await db.query<{ id: string }>(
    "UPDATE users SET password_hash = $2, must_change_password = $3 WHERE email = $1 AND NOT is_guest RETURNING id",
    [normaliseEmail(email), await hashPassword(password), mustChangeFor(email)],
  );
  if (!row) return null;
  await db.query("DELETE FROM sessions WHERE user_id = $1", [row.id]);
  return password;
}

/** Creates the admin account when there is no admin at all, so deleting it on
 *  purpose is not undone by the next setup. It never changes an account. */
export async function ensureAdmin(db: Db): Promise<"created" | "exists" | "taken"> {
  const [admin] = await db.query("SELECT 1 FROM users WHERE role = 'admin' LIMIT 1");
  if (admin) return "exists";
  // An ordinary account with the address is not handed the role.
  const [found] = await db.query("SELECT 1 FROM users WHERE email = $1", [ADMIN_EMAIL]);
  if (found) return "taken";
  await db.query("INSERT INTO users (email, password_hash, role) VALUES ($1, $2, 'admin') ON CONFLICT (email) DO NOTHING", [
    ADMIN_EMAIL,
    await hashPassword(ADMIN_PASSWORD),
  ]);
  return "created";
}

/** Signs out every other session, in case one is why the password is changing. */
export async function changePassword(db: Db, userId: string, password: string, keepToken: string): Promise<void> {
  await db.query("UPDATE users SET password_hash = $2, must_change_password = false WHERE id = $1 AND NOT is_guest", [userId, await hashPassword(password)]);
  await db.query("DELETE FROM sessions WHERE user_id = $1 AND token_hash <> $2", [userId, hashToken(keepToken)]);
}

/** Saving happens on every edit, so this is generous; it stops a loop. */
export function saveLimits(userId: string): Limit[] {
  return [{ key: `save:${userId}`, max: 120, windowMs: 60_000 }];
}
