/**
 * User management against a real Postgres: only an active admin may act, a
 * temporary password unlocks nothing but replacing it, and one admin always
 * remains (docs/adr/0012-user-management.md).
 */

import { beforeAll, beforeEach, describe, expect, it } from 'vitest'
import { createLocalDb } from '../db/local.js'
import { handle as auth } from './auth.js'
import { handle as workspace } from './workspace.js'
import { ensureAdmin, resetPassword } from './_lib/auth.js'
import { setDb, type Db } from './_lib/db.js'

let db: Db

beforeAll(async () => {
  db = await createLocalDb()
  setDb(db, { local: true })
}, 60_000)

const ORIGIN = 'http://app.test'
const ADMIN = 'admin@byteprism.com'
let calls = 0

function send(path: string, init: { method?: string; body?: unknown; cookie?: string } = {}) {
  // A fresh address each time, so the sign-in limits are not what is tested.
  const headers: Record<string, string> = { host: 'app.test', origin: ORIGIN, 'x-forwarded-for': `10.1.0.${++calls}` }
  if (init.cookie) headers.cookie = init.cookie
  return new Request(`${ORIGIN}${path}`, { method: init.method ?? 'GET', headers, body: init.body === undefined ? undefined : JSON.stringify(init.body) })
}

const post = (action: string, body: unknown, cookie?: string) => auth(send(`/api/auth?action=${action}`, { method: 'POST', body, cookie }))
const get = (action: string, cookie?: string) => auth(send(`/api/auth?action=${action}`, { cookie }))
const login = (email: string, password: string) => post('login', { email, password })
const cookieOf = (response: Response) => response.headers.get('set-cookie')!.split(';')[0]!
const signIn = async (email: string, password: string) => cookieOf(await login(email, password))
const whoAmI = async (cookie: string) => (await (await auth(send('/api/auth', { cookie }))).json()).user
const idOf = async (email: string) => (await db.query<{ id: string }>('SELECT id FROM users WHERE email = $1', [email]))[0]!.id
const history = async (cookie: string) => (await (await get('history', cookie)).json()).events
const load = (cookie: string) => workspace(send('/api/workspace?kind=dashboards', { cookie }))
const save = (cookie: string) => workspace(send('/api/workspace?kind=dashboards', { method: 'PUT', cookie, body: { data: {}, baseRevision: 0 } }))

let boss: string

/** Adds an account through the API and returns its temporary password. */
async function add(email: string, role: 'user' | 'admin' = 'user', cookie = boss): Promise<string> {
  const response = await post('add-user', { email, role }, cookie)
  expect(response.status).toBe(200)
  return (await response.json()).password
}

/** An account past its first sign-in, signed in. */
async function member(email: string, role: 'user' | 'admin' = 'user'): Promise<string> {
  const temporary = await add(email, role)
  const cookie = await signIn(email, temporary)
  expect((await post('password', { current: temporary, next: 'chosen password' }, cookie)).status).toBe(200)
  return cookie
}

beforeEach(async () => {
  await db.query('DELETE FROM users WHERE email <> $1', [ADMIN])
  await db.query('DELETE FROM admin_events')
  boss = await signIn(ADMIN, 'admin')
})

describe('who may manage users', () => {
  it('is checked on the server for every action', async () => {
    const user = await member('user@fleet.test')
    const userId = await idOf('user@fleet.test')
    const actions: [string, object][] = [
      ['add-user', { email: 'x@fleet.test', role: 'admin' }],
      ['set-role', { userId, role: 'admin' }],
      ['set-disabled', { userId, disabled: true }],
      ['delete-user', { userId }],
      ['reset-password', { userId }],
    ]
    for (const [action, body] of actions) {
      expect((await post(action, body, user)).status, action).toBe(403)
      expect((await post(action, body)).status, action).toBe(401)
    }
    for (const action of ['users', 'history']) {
      expect((await get(action, user)).status, action).toBe(403)
      expect((await get(action)).status, action).toBe(401)
    }
  })

  it('refuses an admin acting on their own account', async () => {
    const userId = await idOf(ADMIN)
    for (const [action, body] of [
      ['set-role', { userId, role: 'user' }],
      ['set-disabled', { userId, disabled: true }],
      ['delete-user', { userId }],
      ['reset-password', { userId }],
    ] as const) {
      expect((await post(action, body, boss)).status, action).toBe(400)
    }
    expect(await whoAmI(boss)).toMatchObject({ admin: true })
  })

  it('keeps one active admin when two demote each other at once', async () => {
    const second = await member('second@fleet.test', 'admin')
    const [a, b] = await Promise.all([
      post('set-role', { userId: await idOf('second@fleet.test'), role: 'user' }, boss),
      post('set-role', { userId: await idOf(ADMIN), role: 'user' }, second),
    ])
    expect([a.status, b.status].sort()).toEqual([200, 403])
    const admins = await db.query<{ email: string }>("SELECT email FROM users WHERE role = 'admin' AND disabled_at IS NULL")
    expect(admins).toHaveLength(1)
    // Put the seeded admin back for the other tests.
    await db.query("UPDATE users SET role = 'admin' WHERE email = $1", [ADMIN])
  })

  it('refuses a malformed request and an account that is gone', async () => {
    expect((await post('add-user', { email: 'nope', role: 'user' }, boss)).status).toBe(400)
    expect((await post('add-user', { email: 'a@fleet.test', role: 'owner' }, boss)).status).toBe(400)
    expect((await post('set-disabled', { userId: 'x', disabled: true }, boss)).status).toBe(400)
    const gone = '00000000-0000-4000-8000-000000000000'
    expect((await post('delete-user', { userId: gone }, boss)).status).toBe(404)
    expect((await post('reset-password', { userId: gone }, boss)).status).toBe(404)
  })
})

describe('adding a user', () => {
  it('returns a temporary password once, and refuses a taken address', async () => {
    const password = await add('New@Fleet.test')
    expect(password.length).toBeGreaterThanOrEqual(12)
    expect((await post('add-user', { email: 'new@fleet.test', role: 'user' }, boss)).status).toBe(409)
    const { users } = await (await get('users', boss)).json()
    expect(users.find((u: { email: string }) => u.email === 'new@fleet.test')).toMatchObject({ admin: false, status: 'password_not_set' })
    expect(JSON.stringify(users)).not.toContain(password)
  })

  it('unlocks nothing but replacing the password until that is done', async () => {
    const temporary = await add('first@fleet.test', 'admin')
    const cookie = await signIn('first@fleet.test', temporary)
    expect(await whoAmI(cookie)).toMatchObject({ mustChangePassword: true })

    const refused = await load(cookie)
    expect(refused.status).toBe(403)
    expect((await refused.json()).code).toBe('password_change_required')
    expect((await save(cookie)).status).toBe(403)
    expect((await get('users', cookie)).status).toBe(403)
    expect((await post('add-user', { email: 'y@fleet.test', role: 'user' }, cookie)).status).toBe(403)
    // The temporary password cannot be kept.
    expect((await post('password', { current: temporary, next: temporary }, cookie)).status).toBe(400)

    expect((await post('password', { current: temporary, next: 'chosen password' }, cookie)).status).toBe(200)
    expect(await whoAmI(cookie)).toMatchObject({ mustChangePassword: false })
    expect((await load(cookie)).status).toBe(200)
  })

  it('does not force a change on the seeded admin address', async () => {
    const second = await member('second@fleet.test', 'admin')
    const { password } = await (await post('reset-password', { userId: await idOf(ADMIN) }, second)).json()
    expect(await (await login(ADMIN, password)).json()).toMatchObject({ user: { mustChangePassword: false } })
    expect(await resetPassword(db, ADMIN)).not.toBeNull()
    const [row] = await db.query<{ must_change_password: boolean }>('SELECT must_change_password FROM users WHERE email = $1', [ADMIN])
    expect(row!.must_change_password).toBe(false)
    // Make it anew with the agreed password, for the other tests.
    await db.query('DELETE FROM users WHERE email = $1', [ADMIN])
    await db.query("DELETE FROM users WHERE role = 'admin'")
    await ensureAdmin(db)
  })

  it('has setup bring the admin address back only when there is no admin at all', async () => {
    await member('second@fleet.test', 'admin')
    await db.query('DELETE FROM users WHERE email = $1', [ADMIN])
    expect(await ensureAdmin(db)).toBe('exists')
    expect(await db.query('SELECT 1 FROM users WHERE email = $1', [ADMIN])).toEqual([])
    await db.query("DELETE FROM users WHERE email = 'second@fleet.test'")
    expect(await ensureAdmin(db)).toBe('created')
  })

  it('forces a change after a command-line reset', async () => {
    await member('cli@fleet.test')
    const password = (await resetPassword(db, 'cli@fleet.test'))!
    expect(await (await login('cli@fleet.test', password)).json()).toMatchObject({ user: { mustChangePassword: true } })
  })
})

describe('ending access', () => {
  it('disables: sessions end, sign-in says so only to the right password, and enable undoes it', async () => {
    const user = await member('off@fleet.test')
    const userId = await idOf('off@fleet.test')
    expect((await post('set-disabled', { userId, disabled: true }, boss)).status).toBe(200)

    expect(await whoAmI(user)).toBeNull()
    expect((await save(user)).status).toBe(401)
    const right = await login('off@fleet.test', 'chosen password')
    expect(right.status).toBe(403)
    expect((await right.json()).error).toBe('This account is disabled. Contact your admin.')
    expect(right.headers.get('set-cookie')).toBeNull()
    expect((await login('off@fleet.test', 'wrong password')).status).toBe(401)

    expect((await post('set-disabled', { userId, disabled: false }, boss)).status).toBe(200)
    expect((await login('off@fleet.test', 'chosen password')).status).toBe(200)
  })

  it('does not count a disabled admin as one', async () => {
    const second = await member('second@fleet.test', 'admin')
    await post('set-disabled', { userId: await idOf('second@fleet.test'), disabled: true }, boss)
    expect((await post('set-disabled', { userId: await idOf(ADMIN), disabled: true }, second)).status).toBe(401)
  })

  it('resets: sessions end and the next sign-in must choose again', async () => {
    const user = await member('reset@fleet.test')
    const { password } = await (await post('reset-password', { userId: await idOf('reset@fleet.test') }, boss)).json()
    expect(await whoAmI(user)).toBeNull()
    expect(await (await login('reset@fleet.test', password)).json()).toMatchObject({ user: { mustChangePassword: true } })
  })

  it('deletes the account with its sessions and documents', async () => {
    const user = await member('bye@fleet.test')
    expect((await save(user)).status).toBe(200)
    const userId = await idOf('bye@fleet.test')
    expect((await post('delete-user', { userId }, boss)).status).toBe(200)
    expect(await whoAmI(user)).toBeNull()
    expect((await login('bye@fleet.test', 'chosen password')).status).toBe(401)
    expect(await db.query('SELECT 1 FROM documents WHERE user_id = $1', [userId])).toEqual([])
  })
})

describe('demo guests', () => {
  const list = async () => (await get('users', boss)).json()

  it('lists them apart from accounts, active while their session lasts', async () => {
    const stays = cookieOf(await post('guest', {}))
    const leaves = cookieOf(await post('guest', {}))
    const idles = cookieOf(await post('guest', {}))
    await post('logout', {}, leaves)
    const { id } = await whoAmI(idles)
    await db.query("UPDATE sessions SET last_active_at = now() - interval '16 minutes' WHERE user_id = $1", [id])

    const { users, guests, guestTotal } = await list()
    expect(users.map((u: { email: string }) => u.email)).toEqual([ADMIN])
    expect(guestTotal).toBe(3)
    expect(guests.map((g: { active: boolean }) => g.active)).toEqual([true, false, false])
    expect(guests[0].id).toBe((await whoAmI(stays)).id)
    expect(JSON.stringify(guests)).not.toContain('@')
  })

  it('cannot be acted on', async () => {
    const { id } = await whoAmI(cookieOf(await post('guest', {})))
    expect((await post('delete-user', { userId: id }, boss)).status).toBe(404)
    expect((await post('reset-password', { userId: id }, boss)).status).toBe(404)
  })
})

describe('history', () => {
  it('records each action once, newest first, with no password, and outlives the account', async () => {
    const temporary = await add('trail@fleet.test')
    const userId = await idOf('trail@fleet.test')
    await post('set-role', { userId, role: 'admin' }, boss)
    // Already so: nothing happened, so nothing is recorded.
    expect((await post('set-role', { userId, role: 'admin' }, boss)).status).toBe(200)
    await post('set-disabled', { userId, disabled: true }, boss)
    await post('set-disabled', { userId, disabled: false }, boss)
    const { password } = await (await post('reset-password', { userId }, boss)).json()
    await post('delete-user', { userId }, boss)

    const events = await history(boss)
    expect(events.map((e: { action: string }) => e.action)).toEqual(['delete', 'reset', 'enable', 'disable', 'role', 'add'])
    expect(events.every((e: { adminEmail: string; userEmail: string }) => e.adminEmail === ADMIN && e.userEmail === 'trail@fleet.test')).toBe(true)
    expect(events[4].role).toBe('admin')
    expect(events[5].role).toBe('user')
    const dump = JSON.stringify(await db.query('SELECT * FROM admin_events'))
    for (const secret of [temporary, password, 'scrypt']) expect(dump).not.toContain(secret)
  })

  it('shows the latest 100 and keeps the rest', async () => {
    await db.query("INSERT INTO admin_events (admin_email, action, user_email) SELECT 'a@b.co', 'enable', 'n' || g FROM generate_series(1, 105) g")
    const events = await history(boss)
    expect(events).toHaveLength(100)
    expect(events[0].userEmail).toBe('n105')
  })

  it('is not written when the change cannot be', async () => {
    // Action and entry are one statement: break the entry and the change goes too.
    await db.query("ALTER TABLE admin_events ADD CONSTRAINT refuse_all CHECK (false) NOT VALID")
    expect((await post('add-user', { email: 'lost@fleet.test', role: 'user' }, boss)).status).toBe(500)
    await db.query('ALTER TABLE admin_events DROP CONSTRAINT refuse_all')
    expect(await db.query("SELECT 1 FROM users WHERE email = 'lost@fleet.test'")).toEqual([])
  })
})
