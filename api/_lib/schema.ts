/**
 * The database schema, as numbered migrations. Each runs once, in a transaction,
 * and is recorded in schema_migrations. Never edit one that has been applied:
 * add the next number.
 *
 * Catalog rows keep their definition as JSON: it is read and written whole, and
 * the TypeScript types are the contract. Dashboards and chats are whole
 * documents for the same reason, since PanelSpec already describes them.
 */

import { SEED_CITY_LOOPS } from "../../db/seed/cityLoops.js";
import type { Db } from "./db.js";

const CATALOG_TABLES = ["projects", "devices", "streams", "routes", "rollouts"] as const;

const BASELINE: readonly string[] = [
  `CREATE TABLE IF NOT EXISTS catalog_version (id boolean PRIMARY KEY DEFAULT true CHECK (id), version integer NOT NULL)`,
  `INSERT INTO catalog_version (version) VALUES (1) ON CONFLICT (id) DO NOTHING`,
  `CREATE TABLE IF NOT EXISTS projects (id text PRIMARY KEY, position integer NOT NULL, data jsonb NOT NULL)`,
  `CREATE TABLE IF NOT EXISTS devices (id text PRIMARY KEY, project_id text NOT NULL REFERENCES projects(id) ON DELETE CASCADE, position integer NOT NULL, data jsonb NOT NULL)`,
  `CREATE TABLE IF NOT EXISTS streams (name text PRIMARY KEY, position integer NOT NULL, data jsonb NOT NULL)`,
  `CREATE TABLE IF NOT EXISTS routes (name text PRIMARY KEY, position integer NOT NULL, data jsonb NOT NULL)`,
  `CREATE TABLE IF NOT EXISTS rollouts (name text PRIMARY KEY, position integer NOT NULL, data jsonb NOT NULL)`,
  // Any change to the catalog raises the version, which is how running servers
  // know to read it again. Editing a row by hand therefore just works.
  `CREATE OR REPLACE FUNCTION bump_catalog_version() RETURNS trigger LANGUAGE plpgsql AS $$
   BEGIN UPDATE catalog_version SET version = version + 1; RETURN NULL; END $$`,
  ...CATALOG_TABLES.flatMap((table) => [
    `DROP TRIGGER IF EXISTS ${table}_version ON ${table}`,
    `CREATE TRIGGER ${table}_version AFTER INSERT OR UPDATE OR DELETE ON ${table} FOR EACH STATEMENT EXECUTE FUNCTION bump_catalog_version()`,
  ]),
  `CREATE TABLE IF NOT EXISTS users (
     id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
     email text NOT NULL UNIQUE,
     password_hash text,
     is_guest boolean NOT NULL DEFAULT false,
     expires_at timestamptz,
     created_at timestamptz NOT NULL DEFAULT now())`,
  `CREATE TABLE IF NOT EXISTS sessions (
     token_hash text PRIMARY KEY,
     user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
     expires_at timestamptz NOT NULL)`,
  `CREATE INDEX IF NOT EXISTS sessions_user ON sessions (user_id)`,
  `CREATE TABLE IF NOT EXISTS documents (
     user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
     kind text NOT NULL,
     data jsonb NOT NULL,
     revision integer NOT NULL,
     updated_at timestamptz NOT NULL DEFAULT now(),
     PRIMARY KEY (user_id, kind))`,
  `CREATE TABLE IF NOT EXISTS rate_limits (key text PRIMARY KEY, count integer NOT NULL, until timestamptz NOT NULL)`,
];

/** Columns the app never reads must agree with the JSON it does read.
 *  `IS NOT DISTINCT FROM` so that a missing key fails rather than passes. */
const same = (table: string, key: string, column: string) =>
  `ALTER TABLE ${table} ADD CONSTRAINT ${table}_${column}_matches CHECK ((data->>'${key}') IS NOT DISTINCT FROM ${column})`;

const hasKeys = (table: string, keys: string[]) =>
  `ALTER TABLE ${table} ADD CONSTRAINT ${table}_data_keys CHECK (data ?& array[${keys.map((k) => `'${k}'`).join(", ")}])`;

const INTEGRITY: readonly string[] = [
  same("projects", "id", "id"),
  same("devices", "id", "id"),
  same("devices", "fleetId", "project_id"),
  same("streams", "name", "name"),
  hasKeys("projects", ["name", "region", "operator", "size", "kind", "mix"]),
  hasKeys("devices", ["region", "model", "firmware", "health", "silentForSec", "deviceClass", "cohort"]),
  hasKeys("streams", ["label", "description", "cadenceSec", "deviceClasses", "fields"]),
  hasKeys("rollouts", ["actionName", "targetVersion", "phaseStartedHoursAgo", "outcomeMix", "rollbackShare"]),
  `ALTER TABLE routes ADD CONSTRAINT routes_data_array CHECK (jsonb_typeof(data) = 'array')`,
  `ALTER TABLE rollouts ADD CONSTRAINT rollouts_name_known CHECK (name IN ('two_wheeler', 'truck', 'bess'))`,

  `ALTER TABLE users ADD CONSTRAINT users_email_normalised CHECK (email = lower(btrim(email)))`,
  `ALTER TABLE users ADD CONSTRAINT users_guest_or_account CHECK (
     (is_guest AND password_hash IS NULL AND expires_at IS NOT NULL) OR
     (NOT is_guest AND password_hash IS NOT NULL AND expires_at IS NULL))`,
  `ALTER TABLE documents ADD CONSTRAINT documents_kind_known CHECK (kind IN ('dashboards', 'dashboards-backup', 'conversations', 'preferences'))`,
  `ALTER TABLE documents ADD CONSTRAINT documents_revision_positive CHECK (revision >= 1)`,
  `ALTER TABLE documents ADD CONSTRAINT documents_data_object CHECK (jsonb_typeof(data) = 'object')`,

  `CREATE INDEX devices_project ON devices (project_id)`,
  `CREATE INDEX sessions_expiry ON sessions (expires_at)`,
  `CREATE INDEX users_guest_expiry ON users (expires_at) WHERE is_guest`,

  // One version back, so a bad save can be undone by hand.
  `ALTER TABLE documents ADD COLUMN previous_data jsonb`,
  `CREATE FUNCTION keep_previous_document() RETURNS trigger LANGUAGE plpgsql AS $$
   BEGIN NEW.previous_data = OLD.data; RETURN NEW; END $$`,
  `CREATE TRIGGER documents_previous BEFORE UPDATE OF data ON documents FOR EACH ROW EXECUTE FUNCTION keep_previous_document()`,

  // What a catalog row was before it was changed or removed, and by whom.
  `CREATE TABLE catalog_history (
     id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
     table_name text NOT NULL,
     operation text NOT NULL,
     old_row jsonb NOT NULL,
     changed_by text NOT NULL DEFAULT current_user,
     changed_at timestamptz NOT NULL DEFAULT now())`,
  `CREATE FUNCTION record_catalog_change() RETURNS trigger LANGUAGE plpgsql AS $$
   BEGIN
     INSERT INTO catalog_history (table_name, operation, old_row) VALUES (TG_TABLE_NAME, TG_OP, to_jsonb(OLD));
     RETURN NULL;
   END $$`,
  `CREATE FUNCTION touch_updated_at() RETURNS trigger LANGUAGE plpgsql AS $$
   BEGIN NEW.updated_at = now(); RETURN NEW; END $$`,
  ...CATALOG_TABLES.flatMap((table) => [
    `ALTER TABLE ${table} ADD COLUMN updated_at timestamptz NOT NULL DEFAULT now()`,
    `CREATE TRIGGER ${table}_touch BEFORE UPDATE ON ${table} FOR EACH ROW EXECUTE FUNCTION touch_updated_at()`,
    `CREATE TRIGGER ${table}_history AFTER UPDATE OR DELETE ON ${table} FOR EACH ROW EXECUTE FUNCTION record_catalog_change()`,
    `CREATE TRIGGER ${table}_truncate_version AFTER TRUNCATE ON ${table} FOR EACH STATEMENT EXECUTE FUNCTION bump_catalog_version()`,
  ]),
];

/** A project's device count is counted from its devices when read: a stored
 *  copy goes stale as soon as one is added or removed. */
const DEVICE_COUNT: readonly string[] = [
  `ALTER TABLE projects DROP CONSTRAINT projects_data_keys`,
  `UPDATE projects SET data = data - 'size'`,
  hasKeys("projects", ["name", "region", "operator", "kind", "mix"]),
];

/** Who may manage accounts, and when a session was last used by a person.
 *  Sessions opened under the longer lifetimes are cut to the new one. */
const ACCOUNTS: readonly string[] = [
  `ALTER TABLE users ADD COLUMN role text NOT NULL DEFAULT 'user'`,
  `ALTER TABLE users ADD CONSTRAINT users_role_known CHECK (role IN ('user', 'admin') AND NOT (is_guest AND role = 'admin'))`,
  `ALTER TABLE sessions ADD COLUMN last_active_at timestamptz NOT NULL DEFAULT now()`,
  `UPDATE sessions SET expires_at = LEAST(expires_at, now() + interval '2 hours')`,
];

/** Accounts an admin manages (ADR 0012). The history holds addresses as text,
 *  not links to users, so it survives an account being deleted. */
const USER_MANAGEMENT: readonly string[] = [
  `ALTER TABLE users ADD COLUMN disabled_at timestamptz`,
  `ALTER TABLE users ADD COLUMN must_change_password boolean NOT NULL DEFAULT false`,
  `CREATE TABLE admin_events (
     id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
     at timestamptz NOT NULL DEFAULT now(),
     admin_email text NOT NULL,
     action text NOT NULL CHECK (action IN ('add', 'role', 'disable', 'enable', 'delete', 'reset')),
     user_email text NOT NULL,
     role text CHECK (role IN ('user', 'admin')))`,
];

/** Scooter loops for a database seeded before they existed. A new database has
 *  no projects yet and gets them from the seed instead. */
const CITY_LOOPS: readonly string[] = [
  `INSERT INTO routes (name, position, data)
   SELECT r.key, 100 + row_number() OVER (), r.value FROM jsonb_each('${JSON.stringify(SEED_CITY_LOOPS)}') AS r
   WHERE EXISTS (SELECT 1 FROM projects)
   ON CONFLICT (name) DO NOTHING`,
];

export interface Migration {
  id: number;
  name: string;
  statements: readonly string[];
}

export const MIGRATIONS: readonly Migration[] = [
  // Safe to run over tables that already exist, which is how a database set up
  // before migrations were recorded joins them.
  { id: 1, name: "baseline", statements: BASELINE },
  { id: 2, name: "integrity", statements: INTEGRITY },
  { id: 3, name: "device-count", statements: DEVICE_COUNT },
  { id: 4, name: "accounts", statements: ACCOUNTS },
  { id: 5, name: "user-management", statements: USER_MANAGEMENT },
  { id: 6, name: "city-loops", statements: CITY_LOOPS },
];

/** Applies what has not run yet and returns their names. */
export async function migrateSchema(db: Db, migrations: readonly Migration[] = MIGRATIONS): Promise<string[]> {
  await db.query("CREATE TABLE IF NOT EXISTS schema_migrations (id integer PRIMARY KEY, name text NOT NULL, applied_at timestamptz NOT NULL DEFAULT now())");
  const done = new Set((await db.query<{ id: number }>("SELECT id FROM schema_migrations")).map((row) => row.id));
  const applied: string[] = [];
  for (const { id, name, statements } of migrations) {
    if (done.has(id)) continue;
    await db.transaction([...statements, `INSERT INTO schema_migrations (id, name) VALUES (${id}, '${name}')`]);
    applied.push(name);
  }
  return applied;
}
