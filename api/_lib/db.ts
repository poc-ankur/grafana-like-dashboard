/**
 * The one way the API reaches Postgres. Production uses Neon over HTTP, which
 * suits short-lived functions. Local development and the tests hand in an
 * in-process Postgres instead (setDb), so neither needs a cloud database.
 */

import { neon } from "@neondatabase/serverless";

export interface Db {
  query<T = Record<string, unknown>>(sql: string, params?: unknown[]): Promise<T[]>;
  /** All of the statements, or none of them. */
  transaction(statements: readonly string[]): Promise<void>;
}

export class DbNotConfigured extends Error {
  constructor() {
    super("DATABASE_URL is not set");
    this.name = "DbNotConfigured";
  }
}

/** The database did not answer. Not the same as answering "that is wrong". */
export class DbUnreachable extends Error {
  constructor(cause: unknown) {
    super(`The database is unreachable: ${cause instanceof Error ? cause.message : String(cause)}`);
    this.name = "DbUnreachable";
  }
}

/** Postgres error classes for a lost connection, no room left and shutting down. */
const OUTAGE_CODES = /^(08|53|57P)/;

/** Neon's driver keeps the network error in `sourceError`, and gives a failing
 *  proxy's reply no Postgres code. Anything else is a statement at fault: a bug. */
export function isOutage(error: unknown): boolean {
  if (!(error instanceof Error)) return false;
  const { code, sourceError } = error as { code?: unknown; sourceError?: unknown };
  if (sourceError) return true;
  if (typeof code === "string") return OUTAGE_CODES.test(code);
  return /^Server error \(HTTP status (429|5\d\d)\)/.test(error.message);
}

async function reached<T>(run: () => Promise<T>): Promise<T> {
  try {
    return await run();
  } catch (error) {
    throw isOutage(error) ? new DbUnreachable(error) : error;
  }
}

interface Shared {
  __byteprismDb?: Db;
  __byteprismLocalDb?: boolean;
  process?: { env?: Record<string, string | undefined> };
}
// On globalThis so the dev server's separately loaded modules see the same one.
const shared = globalThis as unknown as Shared;

/** Use this database instead of Neon. `local` also relaxes the sign-up limits,
 *  which a developer or an end-to-end run would otherwise exhaust. */
export function setDb(db: Db | undefined, options: { local?: boolean } = {}): void {
  shared.__byteprismDb = db;
  shared.__byteprismLocalDb = options.local ?? false;
}

export const isLocalDb = (): boolean => shared.__byteprismLocalDb === true;

export function hasDb(): boolean {
  return Boolean(shared.__byteprismDb ?? shared.process?.env?.DATABASE_URL);
}

export function getDb(): Db {
  if (shared.__byteprismDb) return shared.__byteprismDb;
  const url = shared.process?.env?.DATABASE_URL;
  if (!url) throw new DbNotConfigured();
  const sql = neon(url);
  const db: Db = {
    query: async <T>(text: string, params: unknown[] = []) => (await reached(async () => sql.query(text, params))) as T[],
    transaction: async (statements) => {
      await reached(async () => sql.transaction(statements.map((statement) => sql.query(statement))));
    },
  };
  shared.__byteprismDb = db;
  return db;
}
