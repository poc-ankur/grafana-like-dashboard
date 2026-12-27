/**
 * The catalog on the server: read from the database once, kept in memory, and
 * read again only when its version number moves. Readings therefore rarely
 * touch the database, which lets a free Neon project sleep.
 */

import { loadCatalog, type CatalogSnapshot } from "../../src/shared/catalog/snapshot.js";
import { catalogProblem } from "./catalogCheck.js";
import type { Db } from "./db.js";

/** How long a server trusts its copy before asking for the version again. */
export const VERSION_CHECK_MS = 30_000;

let cached: { db: Db; snapshot: CatalogSnapshot; checkedAt: number } | null = null;

async function readVersion(db: Db): Promise<number> {
  const [row] = await db.query<{ version: number }>("SELECT version FROM catalog_version");
  if (!row) throw new Error("The database has not been set up: run the setup script");
  return row.version;
}

async function read(db: Db, version: number): Promise<CatalogSnapshot> {
  const rows = async <T>(table: string, key: string) =>
    db.query<{ key: string; data: T }>(`SELECT ${key} AS key, data FROM ${table} ORDER BY position`);
  const [fleets, devices, streams, routes, rollouts] = await Promise.all([
    rows<CatalogSnapshot["fleets"][number]>("projects", "id"),
    rows<CatalogSnapshot["devices"][number]>("devices", "id"),
    rows<CatalogSnapshot["streams"][number]>("streams", "name"),
    rows<CatalogSnapshot["routes"][string]>("routes", "name"),
    rows<unknown>("rollouts", "name"),
  ]);
  if (fleets.length === 0) throw new Error("The database holds no projects: run the setup script");
  const counts = new Map<string, number>();
  for (const { data } of devices) counts.set(data.fleetId, (counts.get(data.fleetId) ?? 0) + 1);
  return {
    version,
    fleets: fleets.map((r) => ({ ...r.data, size: counts.get(r.key) ?? 0 })),
    devices: devices.map((r) => r.data),
    streams: streams.map((r) => r.data),
    routes: Object.fromEntries(routes.map((r) => [r.key, r.data])),
    rollouts: Object.fromEntries(rollouts.map((r) => [r.key, r.data])) as CatalogSnapshot["rollouts"],
  };
}

export async function ensureCatalog(db: Db, now = Date.now()): Promise<CatalogSnapshot> {
  if (cached?.db === db && now - cached.checkedAt < VERSION_CHECK_MS) return cached.snapshot;
  const version = await readVersion(db);
  if (cached?.db === db && cached.snapshot.version === version) {
    cached.checkedAt = now;
    return cached.snapshot;
  }
  const snapshot = await read(db, version);
  const problem = catalogProblem(snapshot);
  if (problem) {
    console.error(`Catalog version ${version} was rejected: ${problem}`);
    // The last good copy stays in use. A server that never had one cannot serve.
    if (cached?.db !== db) throw new Error("The catalog in the database is not usable");
    cached.checkedAt = now;
    return cached.snapshot;
  }
  loadCatalog(snapshot);
  cached = { db, snapshot, checkedAt: now };
  return snapshot;
}
