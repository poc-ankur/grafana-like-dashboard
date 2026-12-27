/** Projects, devices and streams, as the browser needs them at start-up. */

import { ensureCatalog } from "./_lib/catalog.js";
import { getDb } from "./_lib/db.js";
import { badMethod, guarded, json, SHARED_30S } from "./_lib/http.js";

export async function handle(request: Request): Promise<Response> {
  if (request.method !== "GET") return badMethod("GET");
  return guarded("catalog", async () => {
    const snapshot = await ensureCatalog(getDb());
    // Each device's rollout plan is the query engine's business only.
    const devices = snapshot.devices.map((device) => ({ ...device, ota: undefined }));
    return json({ ...snapshot, devices }, 200, SHARED_30S);
  });
}

export default { fetch: handle };
