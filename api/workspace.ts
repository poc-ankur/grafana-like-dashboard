/**
 * A user's own documents: dashboards, conversations and preferences.
 *
 * Every query is filtered by the signed-in user's id, taken from the session and
 * never from the request. A save names the revision it started from, so two
 * tabs cannot silently overwrite each other.
 */

import { z } from "zod";
import { allowAttempt, saveLimits, sessionUser } from "./_lib/auth.js";
import { getDb, type Db } from "./_lib/db.js";
import { badMethod, fromThisSite, guarded, json, refuse } from "./_lib/http.js";

export const KINDS = ["dashboards", "dashboards-backup", "conversations", "preferences"] as const;
export const MAX_DOCUMENT_BYTES = 1_000_000;
/** Demo workspaces are free to create, so they get less room. */
export const MAX_GUEST_BYTES = 300_000;
const MAX_PREFERENCES_BYTES = 4_000;

const kindSchema = z.enum(KINDS);
const saveSchema = z.strictObject({ data: z.record(z.string(), z.unknown()), baseRevision: z.number().int().min(0) });

async function save(db: Db, userId: string, kind: string, data: unknown, base: number): Promise<number | null> {
  const params = [userId, kind, JSON.stringify(data)];
  const [row] =
    base === 0
      ? await db.query<{ revision: number }>(
          "INSERT INTO documents (user_id, kind, data, revision) VALUES ($1, $2, $3::jsonb, 1) ON CONFLICT (user_id, kind) DO NOTHING RETURNING revision",
          params,
        )
      : await db.query<{ revision: number }>(
          "UPDATE documents SET data = $3::jsonb, revision = revision + 1, updated_at = now() WHERE user_id = $1 AND kind = $2 AND revision = $4 RETURNING revision",
          [...params, base],
        );
  return row?.revision ?? null;
}

export async function handle(request: Request): Promise<Response> {
  if (request.method !== "GET" && request.method !== "PUT") return badMethod("GET, PUT");
  const kind = kindSchema.safeParse(new URL(request.url, "http://local").searchParams.get("kind"));
  if (!kind.success) return refuse(404, "not_found", "unknown document");
  if (request.method === "PUT" && !fromThisSite(request)) return refuse(403, "forbidden", "forbidden");

  return guarded("workspace", async () => {
    const db = getDb();
    const user = await sessionUser(db, request);
    if (!user) return refuse(401, "signed_out", "signed out");
    if (user.mustChangePassword) return refuse(403, "password_change_required", "choose a new password first");

    if (request.method === "GET") {
      const [row] = await db.query<{ data: unknown; revision: number }>("SELECT data, revision FROM documents WHERE user_id = $1 AND kind = $2", [user.id, kind.data]);
      return json({ data: row?.data ?? null, revision: row?.revision ?? 0 });
    }

    if (!(await allowAttempt(db, saveLimits(user.id)))) return refuse(429, "too_many", "too many saves");
    const limit = kind.data === "preferences" ? MAX_PREFERENCES_BYTES : user.guest ? MAX_GUEST_BYTES : MAX_DOCUMENT_BYTES;
    const text = await request.text();
    if (new TextEncoder().encode(text).length > limit) return refuse(413, "too_large", "too large to save");
    let body: unknown;
    try {
      body = JSON.parse(text);
    } catch {
      return refuse(400, "bad_request", "bad request");
    }
    const parsed = saveSchema.safeParse(body);
    if (!parsed.success) return refuse(400, "bad_request", "bad request");
    const revision = await save(db, user.id, kind.data, parsed.data.data, parsed.data.baseRevision);
    return revision === null ? refuse(409, "changed_elsewhere", "changed elsewhere") : json({ revision });
  });
}

export default { fetch: handle };
