/**
 * The API against a real Postgres (PGlite, in process): what it serves, who it
 * refuses, and that one user can never reach another's work.
 */

import { beforeAll, describe, expect, it } from 'vitest'
import { createLocalDb } from '../db/local.js'
import { decodeResponse } from '../src/shared/query/wire.js'
import { loadCatalog } from '../src/shared/catalog/snapshot.js'
import { seedCatalog } from '../db/seed/catalog.js'
import { handle as auth } from './auth.js'
import { handle as catalog } from './catalog.js'
import { handle as health } from './health.js'
import { handle as query } from './query.js'
import { handle as workspace } from './workspace.js'
import { ensureCatalog, VERSION_CHECK_MS } from './_lib/catalog.js'
import { ensureAdmin, hashPassword, allowAttempt, resetPassword } from './_lib/auth.js'
import { setDb, type Db } from './_lib/db.js'
import { handle as engine } from './_lib/engine/query.js'

let db: Db

beforeAll(async () => {
  db = await createLocalDb()
  setDb(db)
}, 60_000)

const ORIGIN = 'http://app.test'

function send(path: string, init: { method?: string; body?: unknown; cookie?: string; origin?: string | null; ip?: string } = {}) {
  const headers: Record<string, string> = { host: 'app.test' }
  const origin = init.origin === undefined ? ORIGIN : init.origin
  if (origin) headers.origin = origin
  if (init.cookie) headers.cookie = init.cookie
  if (init.ip) headers['x-forwarded-for'] = init.ip
  return new Request(`${ORIGIN}${path}`, { method: init.method ?? 'GET', headers, body: init.body === undefined ? undefined : JSON.stringify(init.body) })
}

const cookieOf = (response: Response) => response.headers.get('set-cookie')!.split(';')[0]!

/** An account that is ready to use, signed in. */
async function signUp(email: string, password = 'correct horse', ip?: string) {
  await db.query('INSERT INTO users (email, password_hash) VALUES ($1, $2)', [email.toLowerCase(), await hashPassword(password)])
  return auth(send('/api/auth?action=login', { method: 'POST', body: { email, password }, ip }))
}

describe('health and catalog', () => {
  it('reports that the database answers', async () => {
    expect(await (await health(send('/api/health'))).json()).toMatchObject({ ok: true })
  })

  it('serves the seeded projects and devices, without the rollout plans, shareable for 30s', async () => {
    const response = await catalog(send('/api/catalog'))
    const body = await response.json()
    expect(body.fleets).toHaveLength(seedCatalog().fleets.length)
    expect(body.devices).toHaveLength(seedCatalog().devices.length)
    expect(body.devices[0]).not.toHaveProperty('ota')
    expect(response.headers.get('cache-control')).toContain('s-maxage=30')
  })

  it('picks up a change made straight in the database, with no restart', async () => {
    const start = Date.now() + 3_600_000
    const before = await ensureCatalog(db, start)
    await db.query(`UPDATE projects SET data = jsonb_set(data, '{name}', '"Renamed project"') WHERE id = 'zypp-del'`)
    // Within the check window the copy in memory is trusted.
    expect((await ensureCatalog(db, start + VERSION_CHECK_MS - 1)).version).toBe(before.version)
    const after = await ensureCatalog(db, start + VERSION_CHECK_MS)
    expect(after.version).toBeGreaterThan(before.version)
    expect(after.fleets.find((f) => f.id === 'zypp-del')!.name).toBe('Renamed project')
  })
})

describe('readings', () => {
  const to = Math.floor(Date.now() / 30_000) * 30_000
  const base = { stream: 'battery', fields: ['soc_pct'], fleetId: 'pilot-pnq', from: to - 3_600_000, to }
  const ask = (q: unknown) => query(send(`/api/query?q=${encodeURIComponent(JSON.stringify(q))}`))

  it('answers exactly as the engine does for the same question', async () => {
    const served = decodeResponse(await (await ask({ ...base, aggregation: 'avg' })).json())
    loadCatalog(seedCatalog())
    const direct = engine({ ...base, aggregation: 'avg', asOf: to }, null)
    expect(served.status).toBe('ok')
    if (served.status !== 'ok' || direct.status !== 'ok') return
    expect(served.series).toEqual(direct.series)
    expect(served.freshness).toEqual(direct.freshness)
  })

  it('accepts the row order a table asks for', async () => {
    expect((await ask({ ...base, mode: 'snapshot', seriesLimit: 200, rowOrder: 'stale-first' })).status).toBe(200)
  })

  it('carries a map’s typed arrays across unchanged', async () => {
    const served = decodeResponse(await (await ask({ ...base, mode: 'track', maxPoints: 5 })).json())
    if (served.status !== 'ok' || !served.track) throw new Error('expected a track')
    expect(served.track.lat).toBeInstanceOf(Float32Array)
    expect(served.track.lat).toHaveLength(served.track.devices.length * served.track.times.length)
  })

  it.each([
    ['no question', ''],
    ['not JSON', 'nope'],
    ['an unknown key', JSON.stringify({ ...base, sql: 'x' })],
    ['a window of a month', JSON.stringify({ ...base, from: to - 31 * 86_400_000 })],
    ['too many points', JSON.stringify({ ...base, maxPoints: 100_000 })],
    ['a time too large to step through', JSON.stringify({ ...base, from: 1e300, to: 1e300 })],
    ['a time in the future', JSON.stringify({ ...base, from: to, to: to + 3 * 86_400_000 })],
    ['thousands of lines', JSON.stringify({ ...base, groupBy: 'device', seriesLimit: 5000 })],
    ['a long playback of a whole fleet', JSON.stringify({ ...base, mode: 'track', maxPoints: 600 })],
  ])('refuses %s', async (_, q) => {
    expect((await query(send(`/api/query?q=${encodeURIComponent(q)}`))).status).toBe(400)
  })
})

describe('accounts', () => {
  it('signs in, stays signed in by cookie, and signs out', async () => {
    const created = await signUp('Ada@Example.com')
    expect(created.status).toBe(200)
    expect(created.headers.get('set-cookie')).toMatch(/HttpOnly/)
    expect(created.headers.get('set-cookie')).toMatch(/SameSite=Lax/)
    const cookie = cookieOf(created)

    expect((await (await auth(send('/api/auth', { cookie }))).json()).user).toMatchObject({ email: 'ada@example.com', guest: false })
    await auth(send('/api/auth?action=logout', { method: 'POST', cookie }))
    expect((await (await auth(send('/api/auth', { cookie }))).json()).user).toBeNull()
  })

  it('keeps no password or token in the database as it was typed', async () => {
    const created = await signUp('hash@example.com', 'plain text password')
    const token = cookieOf(created).split('=')[1]!
    const dump = JSON.stringify([await db.query('SELECT * FROM users'), await db.query('SELECT * FROM sessions')])
    expect(dump).not.toContain('plain text password')
    expect(dump).not.toContain(token)
  })

  it('refuses a wrong password and an unknown address', async () => {
    await signUp('grace@example.com')
    const login = (email: string, password: string) => auth(send('/api/auth?action=login', { method: 'POST', body: { email, password } }))
    expect((await login('grace@example.com', 'wrong password')).status).toBe(401)
    expect((await login('nobody@example.com', 'correct horse')).status).toBe(401)
    expect((await login('GRACE@example.com', 'correct horse')).status).toBe(200)
  })

  it('lets nobody create their own account', async () => {
    const response = await auth(send('/api/auth?action=signup', { method: 'POST', body: { email: 'walkin@example.com', password: 'correct horse' } }))
    expect(response.status).toBe(404)
    expect(await db.query("SELECT 1 FROM users WHERE email = 'walkin@example.com'")).toEqual([])
  })

  it('slows down someone guessing passwords', async () => {
    const guess = () => auth(send('/api/auth?action=login', { method: 'POST', ip: '9.9.9.9', body: { email: 'target@example.com', password: 'guess' } }))
    const statuses: number[] = []
    for (let i = 0; i < 11; i++) statuses.push((await guess()).status)
    expect(statuses.slice(0, 10)).toEqual(Array(10).fill(401))
    expect(statuses[10]).toBe(429)
  })

  it('refuses a change asked for by another site', async () => {
    const response = await auth(send('/api/auth?action=guest', { method: 'POST', origin: 'https://evil.test' }))
    expect(response.status).toBe(403)
  })

  it('gives the owner a way to reset a password, ending old sessions', async () => {
    const cookie = cookieOf(await signUp('reset@example.com'))
    const password = await resetPassword(db, 'reset@example.com')
    expect((await (await auth(send('/api/auth', { cookie }))).json()).user).toBeNull()
    expect((await auth(send('/api/auth?action=login', { method: 'POST', body: { email: 'reset@example.com', password } }))).status).toBe(200)
  })
})

describe('workspace', () => {
  const put = (cookie: string, data: unknown, baseRevision: number, kind = 'dashboards') =>
    workspace(send(`/api/workspace?kind=${kind}`, { method: 'PUT', cookie, body: { data, baseRevision } }))
  const get = async (cookie: string) => (await workspace(send('/api/workspace?kind=dashboards', { cookie }))).json()

  it('keeps each user’s documents to themselves', async () => {
    const one = cookieOf(await signUp('one@example.com'))
    const two = cookieOf(await signUp('two@example.com'))
    expect((await put(one, { mine: 'one' }, 0)).status).toBe(200)
    expect(await get(two)).toEqual({ data: null, revision: 0 })
    expect(await get(one)).toEqual({ data: { mine: 'one' }, revision: 1 })
  })

  it('refuses a save that started from an older copy, and keeps the newer one', async () => {
    const cookie = cookieOf(await signUp('tabs@example.com'))
    await put(cookie, { v: 'first' }, 0)
    expect(await (await put(cookie, { v: 'second' }, 1)).json()).toEqual({ revision: 2 })
    expect((await put(cookie, { v: 'stale' }, 1)).status).toBe(409)
    expect((await put(cookie, { v: 'stale' }, 0)).status).toBe(409)
    expect((await get(cookie)).data).toEqual({ v: 'second' })
  })

  it('refuses the signed out, another site, an unknown document and an oversized one', async () => {
    const cookie = cookieOf(await signUp('strict@example.com'))
    expect((await workspace(send('/api/workspace?kind=dashboards'))).status).toBe(401)
    expect((await workspace(send('/api/workspace?kind=dashboards', { method: 'PUT', cookie, origin: null, body: { data: {}, baseRevision: 0 } }))).status).toBe(403)
    expect((await put(cookie, {}, 0, 'users')).status).toBe(404)
    expect((await put(cookie, { big: 'x'.repeat(1_100_000) }, 0)).status).toBe(413)
  })

  it('gives each guest a private workspace', async () => {
    const guest = () => auth(send('/api/auth?action=guest', { method: 'POST' }))
    const a = cookieOf(await guest())
    const b = cookieOf(await guest())
    await put(a, { mine: true }, 0)
    expect((await get(b)).data).toBeNull()
  })
})

describe('limits', () => {
  it('counts parallel attempts, so none slips past', async () => {
    const limit = [{ key: 'burst', max: 3, windowMs: 60_000 }]
    const results = await Promise.all(Array.from({ length: 10 }, () => allowAttempt(db, limit)))
    expect(results.filter(Boolean)).toHaveLength(3)
  })

  it('starts counting again once the window has passed', async () => {
    const limit = [{ key: 'window', max: 1, windowMs: 1 }]
    expect(await allowAttempt(db, limit)).toBe(true)
    await new Promise((resolve) => setTimeout(resolve, 20))
    expect(await allowAttempt(db, limit)).toBe(true)
  })

  it('gives a demo workspace less room than an account, and stops a saving loop', async () => {
    const guest = cookieOf(await auth(send('/api/auth?action=guest', { method: 'POST' })))
    const put = (kind: string, data: unknown, base: number) => workspace(send(`/api/workspace?kind=${kind}`, { method: 'PUT', cookie: guest, body: { data, baseRevision: base } }))
    expect((await put('dashboards', { big: 'x'.repeat(400_000) }, 0)).status).toBe(413)
    expect((await put('preferences', { big: 'x'.repeat(5_000) }, 0)).status).toBe(413)

    let last = 0
    for (let i = 0; i <= 120 && last !== 429; i++) last = (await put('preferences', {}, i === 0 ? 0 : 999)).status
    expect(last).toBe(429)
  })
})

describe('sessions and accounts', () => {
  const post = (action: string, body: unknown, cookie?: string) => auth(send(`/api/auth?action=${action}`, { method: 'POST', body, cookie }))
  const whoAmI = async (cookie: string) => (await (await auth(send('/api/auth', { cookie }))).json()).user
  const signIn = async (email: string, password: string) => cookieOf(await post('login', { email, password }))
  const age = (email: string, column: 'last_active_at' | 'expires_at', ago: string) =>
    db.query(`UPDATE sessions SET ${column} = now() - interval '${ago}' WHERE user_id = (SELECT id FROM users WHERE email = $1)`, [email])

  it('gives the cookie a two hour life', async () => {
    const response = await signUp('cookie@example.com', undefined, '10.0.0.1')
    expect(response.headers.get('set-cookie')).toContain('Max-Age=7200')
    const { endsInMs } = await response.json()
    // Unused, it ends at the idle limit first.
    expect(endsInMs).toBeGreaterThan(14 * 60_000)
    expect(endsInMs).toBeLessThanOrEqual(15 * 60_000)
  })

  it('ends a session left unused for 15 minutes, and asking who it is does not count as use', async () => {
    const cookie = cookieOf(await signUp('idle@example.com', undefined, '10.0.0.2'))
    await age('idle@example.com', 'last_active_at', '14 minutes')
    expect(await whoAmI(cookie)).not.toBeNull()
    await age('idle@example.com', 'last_active_at', '16 minutes')
    expect(await whoAmI(cookie)).toBeNull()
    // Too late to revive.
    expect((await post('activity', {}, cookie)).status).toBe(401)
  })

  it('keeps a used session, but never past its two hours', async () => {
    const cookie = cookieOf(await signUp('busy@example.com', undefined, '10.0.0.3'))
    await age('busy@example.com', 'last_active_at', '14 minutes')
    expect((await (await post('activity', {}, cookie)).json()).endsInMs).toBeGreaterThan(14 * 60_000)
    await age('busy@example.com', 'expires_at', '1 second')
    expect((await post('activity', {}, cookie)).status).toBe(401)
    expect(await whoAmI(cookie)).toBeNull()
  })

  it('has an admin with the agreed first password', async () => {
    const response = await post('login', { email: 'admin@byteprism.com', password: 'admin' })
    expect((await response.json()).user).toMatchObject({ email: 'admin@byteprism.com', admin: true })
  })

  it('never resets an existing admin when set up again', async () => {
    await db.query("UPDATE users SET password_hash = 'changed' WHERE email = 'admin@byteprism.com'")
    expect(await ensureAdmin(db)).toBe('exists')
    const [row] = await db.query<{ password_hash: string }>("SELECT password_hash FROM users WHERE email = 'admin@byteprism.com'")
    expect(row!.password_hash).toBe('changed')
    await db.query("UPDATE users SET password_hash = $1 WHERE email = 'admin@byteprism.com'", [await hashPassword('admin')])
  })

  it('changes a password only with the current one, and signs out the other sessions', async () => {
    const here = cookieOf(await signUp('change@example.com', undefined, '10.0.0.4'))
    const elsewhere = await signIn('change@example.com', 'correct horse')
    expect((await post('password', { current: 'wrong one', next: 'a brand new one' }, here)).status).toBe(400)
    expect((await post('password', { current: 'correct horse', next: 'short' }, here)).status).toBe(400)
    expect((await post('password', { current: 'correct horse', next: 'correct horse' }, here)).status).toBe(400)
    expect((await post('password', { current: 'correct horse', next: 'a brand new one' }, here)).status).toBe(200)
    expect(await whoAmI(here)).not.toBeNull()
    expect(await whoAmI(elsewhere)).toBeNull()
    expect((await post('login', { email: 'change@example.com', password: 'a brand new one' })).status).toBe(200)
    expect((await post('login', { email: 'change@example.com', password: 'correct horse' })).status).toBe(401)
  })

  it('refuses a password change without a session, or for a demo', async () => {
    const body = { current: 'x', next: 'a brand new one' }
    expect((await post('password', body)).status).toBe(401)
    const guest = cookieOf(await post('guest', {}))
    expect((await post('password', body, guest)).status).toBe(403)
  })

  it('lets only an admin list accounts and reset a password', async () => {
    const user = cookieOf(await signUp('plain@example.com', undefined, '10.0.0.5'))
    const list = (cookie?: string) => auth(send('/api/auth?action=users', { cookie }))
    expect((await list()).status).toBe(401)
    expect((await list(user)).status).toBe(403)

    const admin = await signIn('admin@byteprism.com', 'admin')
    const { users } = await (await list(admin)).json()
    const plain = users.find((u: { email: string }) => u.email === 'plain@example.com')
    expect(users.every((u: { email: string }) => !u.email.endsWith('@guest.invalid'))).toBe(true)
    expect(JSON.stringify(users)).not.toContain('scrypt')

    expect((await post('reset-password', { userId: plain.id }, user)).status).toBe(403)
    const own = users.find((u: { admin: boolean }) => u.admin)
    expect((await post('reset-password', { userId: own.id }, admin)).status).toBe(400)

    const { password } = await (await post('reset-password', { userId: plain.id }, admin)).json()
    expect(await whoAmI(user)).toBeNull()
    expect((await post('login', { email: 'plain@example.com', password })).status).toBe(200)
  })
})
