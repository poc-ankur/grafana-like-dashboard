/** Writes the starting catalog into an empty database. */

import type { Db } from "../../api/_lib/db.js";
import type { CatalogSnapshot } from "../../src/shared/catalog/snapshot.js";
import { seedCatalog } from "./catalog.js";

/** One statement per table, however many rows: a round trip each would make
 *  seeding 2,400 devices take minutes. */
async function insert(db: Db, table: string, key: string, rows: Array<{ key: string; data: unknown; project?: string }>): Promise<void> {
  const project = table === "devices";
  await db.query(
    `INSERT INTO ${table} (${key}, position, data${project ? ", project_id" : ""})
     SELECT r.key, r.position, r.data${project ? ", r.project" : ""}
     FROM jsonb_to_recordset($1::jsonb) AS r(key text, position integer, data jsonb, project text)
     ON CONFLICT (${key}) DO NOTHING`,
    [JSON.stringify(rows.map((row, position) => ({ ...row, position })))],
  );
}

/** Returns false, and writes nothing, when there is already a catalog: a
 *  re-run must never undo changes made in the database. */
export async function seedDatabase(db: Db, catalog: CatalogSnapshot = seedCatalog()): Promise<boolean> {
  const [existing] = await db.query("SELECT 1 FROM projects LIMIT 1");
  if (existing) return false;
  // The device count is not stored; it is counted when the catalog is read.
  await insert(db, "projects", "id", catalog.fleets.map((f) => ({ key: f.id, data: { ...f, size: undefined } })));
  await insert(db, "devices", "id", catalog.devices.map((d) => ({ key: d.id, project: d.fleetId, data: d })));
  await insert(db, "streams", "name", catalog.streams.map((s) => ({ key: s.name, data: s })));
  await insert(db, "routes", "name", Object.entries(catalog.routes).map(([name, points]) => ({ key: name, data: points })));
  await insert(db, "rollouts", "name", Object.entries(catalog.rollouts).map(([name, rollout]) => ({ key: name, data: rollout })));
  return true;
}
