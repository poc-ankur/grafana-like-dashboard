/**
 * An in-process Postgres (PGlite), set up and seeded, for `npm run dev`, the
 * API tests and end-to-end runs. Never part of a deployment.
 */

import { mkdirSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";
import type { Db } from "../api/_lib/db.js";
import { ensureAdmin } from "../api/_lib/auth.js";
import { migrateSchema } from "../api/_lib/schema.js";
import { seedDatabase } from "./seed/write.js";

/** An empty database, with no tables yet. */
export function openLocalDb(dir?: string): Db {
  if (dir) mkdirSync(dir, { recursive: true });
  const pg = new PGlite(dir);
  const db: Db = {
    query: async <T>(sql: string, params: unknown[] = []) => (await pg.query<T>(sql, params)).rows,
    transaction: async (statements) => {
      await pg.transaction(async (tx) => {
        for (const statement of statements) await tx.query(statement);
      });
    },
  };
  return db;
}

/** `dir` keeps accounts and dashboards between restarts; without it, memory. */
export async function createLocalDb(dir?: string): Promise<Db> {
  const db = openLocalDb(dir);
  await migrateSchema(db);
  await seedDatabase(db);
  await ensureAdmin(db);
  return db;
}
