/** Migrations run once and whole, and the database refuses rows the app cannot use. */

import { beforeAll, describe, expect, it, vi } from 'vitest'
import { createLocalDb, openLocalDb } from '../db/local.js'
import { seedCatalog } from '../db/seed/catalog.js'
import { seedDatabase } from '../db/seed/write.js'
import { ensureCatalog, VERSION_CHECK_MS } from './_lib/catalog.js'
import type { Db } from './_lib/db.js'
import { migrateSchema, MIGRATIONS } from './_lib/schema.js'

let db: Db
const count = async (sql: string) => (await db.query<{ n: number }>(`SELECT count(*)::int AS n FROM ${sql}`))[0]!.n
const version = async () => (await db.query<{ version: number }>('SELECT version FROM catalog_version'))[0]!.version
const user = async () =>
  (await db.query<{ id: string }>("INSERT INTO users (email, password_hash) VALUES ('u' || gen_random_uuid() || '@a.test', 'x') RETURNING id"))[0]!.id

beforeAll(async () => {
  db = await createLocalDb()
}, 60_000)

describe('migrations', () => {
  it('record what has run, and run it only once', async () => {
    expect(await count('schema_migrations')).toBe(MIGRATIONS.length)
    await expect(migrateSchema(db)).resolves.toEqual([])
  })

  it('bring a database set up before them up to date, keeping its data', async () => {
    const older = openLocalDb()
    for (const statement of MIGRATIONS[0]!.statements) await older.query(statement)
    await seedDatabase(older)
    // Those databases stored a device count on each project.
    await older.query(`UPDATE projects SET data = data || '{"size":1}'`)
    await expect(migrateSchema(older)).resolves.toEqual(['baseline', 'integrity', 'device-count', 'accounts', 'user-management', 'city-loops'])
    expect(await older.query("SELECT id FROM projects WHERE data ? 'size'")).toEqual([])
    expect((await older.query<{ n: number }>('SELECT count(*)::int AS n FROM devices'))[0]!.n).toBeGreaterThan(0)
  }, 60_000)

  it('give a database seeded before the scooter loops the same ones a new one gets', async () => {
    const older = openLocalDb()
    await migrateSchema(older, MIGRATIONS.slice(0, 5))
    const { routes, ...rest } = seedCatalog()
    await seedDatabase(older, { ...rest, routes: Object.fromEntries(Object.entries(routes).filter(([name]) => !name.includes('/'))) })
    await expect(migrateSchema(older)).resolves.toEqual(['city-loops'])
    const stored = await older.query<{ name: string; data: unknown }>('SELECT name, data FROM routes ORDER BY position')
    // Same order too: a scooter picks its loop by number.
    expect(stored.map((r) => [r.name, r.data])).toEqual(Object.entries(routes))
  }, 60_000)

  it('leave nothing behind when one fails part way', async () => {
    const broken = [{ id: 99, name: 'broken', statements: ['CREATE TABLE half_done (id int)', 'SELECT * FROM nowhere'] }]
    await expect(migrateSchema(db, broken)).rejects.toThrow()
    await expect(db.query('SELECT 1 FROM half_done')).rejects.toThrow()
    expect(await count('schema_migrations WHERE id = 99')).toBe(0)
  })
})

describe('the database refuses', () => {
  it.each([
    ['a device moved in the column but not the data', "UPDATE devices SET project_id = 'haul-trk' WHERE id = (SELECT id FROM devices WHERE project_id = 'zypp-del' LIMIT 1)"],
    ['a project whose data names another', `UPDATE projects SET data = jsonb_set(data, '{id}', '"other"') WHERE id = 'zypp-del'`],
    ['a stream with its fields removed', "UPDATE streams SET data = data - 'fields' WHERE name = 'battery'"],
    ['an email that is not lower case', "INSERT INTO users (email, password_hash) VALUES ('A@b.test', 'x')"],
    ['an account with no password', "INSERT INTO users (email) VALUES ('c@b.test')"],
    ['a guest that never expires', "INSERT INTO users (email, is_guest) VALUES ('d@b.test', true)"],
  ])('%s', async (_, sql) => {
    await expect(db.query(sql)).rejects.toThrow(/constraint/)
  })

  it('a document of an unknown kind', async () => {
    await expect(db.query("INSERT INTO documents (user_id, kind, data, revision) VALUES ($1, 'other', '{}', 1)", [await user()])).rejects.toThrow(/constraint/)
  })
})

describe('history', () => {
  it('keeps the previous copy of a saved document', async () => {
    const id = await user()
    await db.query(`INSERT INTO documents (user_id, kind, data, revision) VALUES ($1, 'preferences', '{"v":1}', 1)`, [id])
    await db.query(`UPDATE documents SET data = '{"v":2}' WHERE user_id = $1`, [id])
    const [row] = await db.query('SELECT previous_data FROM documents WHERE user_id = $1', [id])
    expect(row).toEqual({ previous_data: { v: 1 } })
  })

  it('records what a catalog row was, and raises the version on a truncate', async () => {
    await db.query("DELETE FROM routes WHERE name = (SELECT name FROM routes LIMIT 1)")
    expect(await count("catalog_history WHERE table_name = 'routes' AND operation = 'DELETE'")).toBe(1)
    const before = await version()
    await db.query('TRUNCATE routes')
    expect(await version()).toBeGreaterThan(before)
  })
})

describe('a catalog the app cannot use', () => {
  it('is rejected, and the last good copy stays', async () => {
    const log = vi.spyOn(console, 'error').mockImplementation(() => {})
    const start = Date.now()
    const good = await ensureCatalog(db, start)
    await db.query(`UPDATE streams SET data = jsonb_set(data, '{cadenceSec}', '"often"') WHERE name = 'battery'`)
    const after = await ensureCatalog(db, start + VERSION_CHECK_MS)
    expect(after).toBe(good)
    expect(log).toHaveBeenCalledWith(expect.stringContaining('cadenceSec'))
    log.mockRestore()
    await db.query(`UPDATE streams SET data = jsonb_set(data, '{cadenceSec}', '10') WHERE name = 'battery'`)
  })
})

describe('a project’s device count', () => {
  it('follows the devices, so deleting one is reflected', async () => {
    const start = Date.now() + 7_200_000
    const size = async (at: number) => (await ensureCatalog(db, at)).fleets.find((f) => f.id === 'pilot-pnq')!.size
    const before = await size(start)
    await db.query("DELETE FROM devices WHERE id = (SELECT id FROM devices WHERE project_id = 'pilot-pnq' LIMIT 1)")
    expect(await size(start + VERSION_CHECK_MS)).toBe(before - 1)
  })
})
