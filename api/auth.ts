/**
 * Accounts: /api/auth. GET answers "who am I", or with ?action=users or
 * ?action=history answers an admin; POST takes ?action=. There is no sign-up:
 * only an admin creates accounts. One function rather than many, to stay well
 * inside the free plan's limit on functions per deployment.
 */

import { z } from "zod";
import {
  allowAttempt,
  changePassword,
  checkCredentials,
  createGuest,
  endSession,
  loginLimits,
  MAX_PASSWORD,
  MIN_PASSWORD,
  newAccountLimits,
  normaliseEmail,
  readSession,
  sessionCookie,
  sessionToken,
  startSession,
  touchSession,
  type Session,
  type User,
} from "./_lib/auth.js";
import { addUser, deleteUser, listAccounts, listGuests, listHistory, resetUser, setDisabled, setRole, type Outcome } from "./_lib/admin.js";
import { getDb, type Db } from "./_lib/db.js";
import { badMethod, clientIp, fromThisSite, guarded, json, refuse } from "./_lib/http.js";

const email = z.string().trim().max(254).regex(/^[^\s@]+@[^\s@]+\.[^\s@]+$/);

const credentials = z.strictObject({
  email,
  password: z.string().min(1).max(MAX_PASSWORD),
});

const passwordChange = z.strictObject({
  current: z.string().min(1).max(MAX_PASSWORD),
  next: z.string().max(MAX_PASSWORD),
});

const role = z.enum(["admin", "user"]);
const accountId = z.strictObject({ userId: z.uuid() });
const newUser = z.strictObject({ email, role });
const roleChange = z.strictObject({ userId: z.uuid(), role });
const disabledChange = z.strictObject({ userId: z.uuid(), disabled: z.boolean() });

const ADMIN_ACTIONS = new Set(["add-user", "set-role", "set-disabled", "delete-user", "reset-password"]);

const TOO_MANY = () => refuse(429, "too_many", "too many attempts, try again later");

const SIGNED_OUT = () => refuse(401, "signed_out", "sign in again");

const FORBIDDEN = () => refuse(403, "forbidden", "forbidden");

const BAD_REQUEST = () => refuse(400, "bad_request", "bad request");

/** The answer to an admin action on an existing account. */
function outcomeReply(outcome: Outcome): Response {
  if (outcome === "missing") return refuse(404, "not_found", "That account no longer exists.");
  return outcome === "forbidden" ? FORBIDDEN() : json({ ok: true });
}

/** Null when the caller may manage accounts, else why not. */
function notAnAdmin(user: User | undefined): Response | null {
  if (!user) return SIGNED_OUT();
  return user.admin && !user.mustChangePassword ? null : FORBIDDEN();
}

async function adminAction(db: Db, admin: User, action: string, text: string): Promise<Response> {
  if (action === "add-user") {
    const body = parseBody(text, newUser);
    if (!body) return refuse(400, "invalid", "Enter a valid email address and a role.");
    const added = await addUser(db, admin.id, body.email, body.role);
    if (added === "taken") return refuse(409, "email_taken", "That email already has an account.");
    return added === "forbidden" ? FORBIDDEN() : json(added);
  }

  const schema = action === "set-role" ? roleChange : action === "set-disabled" ? disabledChange : accountId;
  const body = parseBody<{ userId: string; role?: "admin" | "user"; disabled?: boolean }>(text, schema);
  if (!body) return BAD_REQUEST();
  if (body.userId === admin.id) {
    // Their own password is changed with the current one, like anyone's.
    return refuse(400, "invalid", action === "reset-password" ? "Use Change password for your own account." : "Ask another admin to do this to your account.");
  }
  if (action === "set-role") return outcomeReply(await setRole(db, admin.id, body.userId, body.role!));
  if (action === "set-disabled") return outcomeReply(await setDisabled(db, admin.id, body.userId, body.disabled!));
  if (action === "delete-user") return outcomeReply(await deleteUser(db, admin.id, body.userId));
  const reset = await resetUser(db, admin.id, body.userId);
  return typeof reset === "string" ? outcomeReply(reset) : json(reset);
}

const reply = (session: Session | null, headers: Record<string, string> = {}) =>
  // serverNow lets the browser judge staleness by this clock, not its own.
  json({ user: session?.user ?? null, endsInMs: session?.endsInMs ?? 0, serverNow: Date.now() }, 200, headers);

async function signedIn(db: Db, request: Request, user: User): Promise<Response> {
  const token = await startSession(db, user.id);
  return reply(await readSession(db, token), { "set-cookie": sessionCookie(request, token) });
}

function parseBody<T>(text: string, schema: z.ZodType<T>): T | null {
  try {
    return schema.safeParse(JSON.parse(text)).data ?? null;
  } catch {
    return null;
  }
}

export async function handle(request: Request): Promise<Response> {
  const action = new URL(request.url, "http://local").searchParams.get("action");

  if (request.method === "GET") {
    return guarded("auth", async () => {
      const db = getDb();
      const session = await readSession(db, sessionToken(request));
      if (action !== "users" && action !== "history") return reply(session);
      const refused = notAnAdmin(session?.user);
      if (refused) return refused;
      if (action === "history") return json({ events: await listHistory(db) });
      const { guests, total } = await listGuests(db);
      return json({ users: await listAccounts(db), guests, guestTotal: total });
    });
  }
  if (request.method !== "POST") return badMethod("GET, POST");
  if (!fromThisSite(request)) return refuse(403, "forbidden", "forbidden");

  const text = await request.text();
  if (text.length > 2_000) return refuse(413, "too_large", "request too large");

  return guarded("auth", async () => {
    const db = getDb();
    const ip = clientIp(request);

    if (action === "logout") {
      await endSession(db, request);
      return json({ ok: true }, 200, { "set-cookie": sessionCookie(request, "", 0) });
    }
    if (action === "guest") {
      if (!(await allowAttempt(db, newAccountLimits("guest", ip)))) return TOO_MANY();
      return signedIn(db, request, await createGuest(db));
    }
    if (action === "activity") {
      const session = await touchSession(db, request);
      return session ? reply(session) : SIGNED_OUT();
    }
    if (action && ADMIN_ACTIONS.has(action)) {
      const user = (await readSession(db, sessionToken(request)))?.user;
      return notAnAdmin(user) ?? adminAction(db, user!, action, text);
    }
    if (action === "password") {
      const user = (await readSession(db, sessionToken(request)))?.user;
      if (!user) return SIGNED_OUT();
      if (user.guest) return FORBIDDEN();
      const body = parseBody(text, passwordChange);
      if (!body) return refuse(400, "invalid", "Enter your current password and a new one.");
      if (body.next.length < MIN_PASSWORD) return refuse(400, "invalid", `Use at least ${MIN_PASSWORD} characters.`);
      if (body.next === body.current) return refuse(400, "invalid", "Choose a password different from the current one.");
      if (!(await allowAttempt(db, loginLimits(user.email, ip)))) return TOO_MANY();
      // Not 401: the session is fine, the password typed is not.
      if (!(await checkCredentials(db, user.email, body.current))) return refuse(400, "wrong_credentials", "Your current password is wrong.");
      await changePassword(db, user.id, body.next, sessionToken(request) ?? "");
      return json({ ok: true });
    }
    if (action !== "login") return refuse(404, "not_found", "unknown action");

    const parsed = parseBody(text, credentials);
    if (!parsed) return refuse(400, "invalid", "Enter a valid email address and password.");
    const { email, password } = parsed;

    if (!(await allowAttempt(db, loginLimits(normaliseEmail(email), ip)))) return TOO_MANY();
    const user = await checkCredentials(db, email, password);
    if (!user) return refuse(401, "wrong_credentials", "Email or password is wrong.");
    if (user.disabled) return refuse(403, "disabled", "This account is disabled. Contact your admin.");
    return signedIn(db, request, user);
  });
}

export default { fetch: handle };
