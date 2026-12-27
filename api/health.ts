/** Says whether the API can reach its database. */

import { getDb } from "./_lib/db.js";
import { badMethod, guarded, json } from "./_lib/http.js";

/** Anyone can call this, and each query wakes the database. */
const CACHE_MS = 60_000;
let known: { at: number; version: number } | null = null;

export async function handle(request: Request): Promise<Response> {
  if (request.method !== "GET") return badMethod("GET");
  return guarded("health", async () => {
    if (!known || Date.now() - known.at >= CACHE_MS) {
      const [row] = await getDb().query<{ version: number }>("SELECT version FROM catalog_version");
      known = row ? { at: Date.now(), version: row.version } : null;
    }
    return json({ ok: known !== null, catalogVersion: known?.version ?? null });
  });
}

export default { fetch: handle };
