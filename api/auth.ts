/**
 * Accounts: /api/auth. GET answers "who am I", or with ?action=users lists the
 * accounts for an admin; POST takes ?action=. One function rather than many, to stay well inside the free plan's limit on
 * functions per deployment.
 */

import { z } from "zod";
import {
  allowAttempt,
  changePassword,
  checkCredentials,
  createGuest,
  createUser,
  endSession,
  listAccounts,
  loginLimits,
  MAX_PASSWORD,
  MIN_PASSWORD,
  newAccountLimits,
  normaliseEmail,
  readSession,
  resetPassword,
  sessionCookie,
  sessionToken,
  startSession,
  touchSession,
  type Session,
  type User,
} from "./_lib/auth.js";
import { getDb, type Db } from "./_lib/db.js";
import { badMethod, clientIp, fromThisSite, guarded, json, refuse } from "./_lib/http.js";

const credentials = z.strictObject({
  email: z.string().trim().max(254).regex(/^[^\s@]+@[^\s@]+\.[^\s@]+$/),
  password: z.string().min(1).max(MAX_PASSWORD),
});

const passwordChange = z.strictObject({
  current: z.string().min(1).max(MAX_PASSWORD),
  next: z.string().max(MAX_PASSWORD),
});

const accountId = z.strictObject({ userId: z.uuid() });

const TOO_MANY = () => refuse(429, "too_many", "too many attempts, try again later");

const SIGNED_OUT = () => refuse(401, "signed_out", "sign in again");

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
      if (action !== "users") return reply(session);
      if (!session) return SIGNED_OUT();
      if (!session.user.admin) return refuse(403, "forbidden", "forbidden");
      return json({ users: await listAccounts(db) });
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
    if (action === "password" || action === "reset-password") {
      const user = (await readSession(db, sessionToken(request)))?.user;
      if (!user) return SIGNED_OUT();

      if (action === "reset-password") {
        if (!user.admin) return refuse(403, "forbidden", "forbidden");
        const body = parseBody(text, accountId);
        if (!body) return refuse(400, "bad_request", "bad request");
        const target = (await listAccounts(db)).find((a) => a.id === body.userId);
        if (!target) return refuse(404, "not_found", "no such account");
        // Theirs is changed with the current password, like anyone's.
        if (target.id === user.id) return refuse(400, "invalid", "Use Change password for your own account.");
        return json({ password: await resetPassword(db, target.email) });
      }

      if (user.guest) return refuse(403, "forbidden", "forbidden");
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
    if (action !== "login" && action !== "signup") return refuse(404, "not_found", "unknown action");

    const parsed = parseBody(text, credentials);
    if (!parsed) return refuse(400, "invalid", "Enter a valid email address and password.");
    const { email, password } = parsed;

    if (action === "signup") {
      if (password.length < MIN_PASSWORD) return refuse(400, "invalid", `Use at least ${MIN_PASSWORD} characters.`);
      if (!(await allowAttempt(db, newAccountLimits("signup", ip)))) return TOO_MANY();
      const user = await createUser(db, email, password);
      if (!user) return refuse(409, "email_taken", "That email already has an account.");
      return signedIn(db, request, user);
    }

    if (!(await allowAttempt(db, loginLimits(normaliseEmail(email), ip)))) return TOO_MANY();
    const user = await checkCredentials(db, email, password);
    if (!user) return refuse(401, "wrong_credentials", "Email or password is wrong.");
    return signedIn(db, request, user);
  });
}

export default { fetch: handle };
