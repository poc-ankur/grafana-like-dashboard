/**
 * Takes every screenshot used by README.md and docs/overview.html, so the
 * pictures can be retaken after a visual change instead of drifting from the app.
 *
 *   npm run capture:docs                 all of them
 *   npm run capture:docs -- users 404    only those whose name contains a word
 *
 * It runs its own server on an in-memory database, so a developer's database is
 * never touched, and answers "not configured" for the AI model, so nothing is
 * sent outside and the assistant's replies are the same on every run. Each
 * picture waits for the text it is about: a screen that did not get there fails
 * the run rather than being saved half loaded.
 */

import { chromium } from '@playwright/test'
import { mkdir } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'
import { createServer } from 'vite'

process.env.BYTEPRISM_LOCAL_DB = 'memory'
const OUT = fileURLToPath(new URL('../docs/images/app/', import.meta.url))
const AT_ONCE = 3
// Longer than one live refresh (30s), which one picture waits for.
const WAIT = { timeout: 40_000 }
const PASSWORD = 'correct horse battery'
const wanted = process.argv.slice(2)

const server = await createServer({ server: { port: 5190, strictPort: false }, logLevel: 'error' })
await server.listen()
const BASE = server.resolvedUrls.local[0].replace(/\/$/, '')
const browser = await chromium.launch()
await mkdir(OUT, { recursive: true })

// ---- helpers ---------------------------------------------------------------

/** Its own address, so many sign-ins do not add up to one rate limit. */
const address = () => `10.${[0, 0, 0].map(() => Math.floor(Math.random() * 250) + 1).join('.')}`

async function open({ theme = 'light', size = { width: 1440, height: 900 }, tips = false } = {}) {
  const context = await browser.newContext({
    baseURL: BASE,
    viewport: size,
    reducedMotion: 'reduce',
    extraHTTPHeaders: { 'x-forwarded-for': address() },
  })
  await context.addInitScript(
    ([t, quiet]) => {
      localStorage.setItem('byteprism.theme', t)
      if (quiet) {
        localStorage.setItem('byteprism.welcomeSeen', '1')
        localStorage.setItem('byteprism.tipsOff', '1')
      }
    },
    [theme, !tips],
  )
  const page = await context.newPage()
  page.setDefaultTimeout(WAIT.timeout)
  await page.route('**/api/assistant', (route) =>
    route.fulfill({ status: 503, contentType: 'application/json', body: '{"error":"not configured","code":"not_configured"}' }),
  )
  return page
}

/** Usable: the boot screen is gone. */
async function ready(page) {
  await page.waitForFunction(() => {
    const shell = document.querySelector('.app-shell')
    return shell && !shell.hasAttribute('inert')
  }, null, WAIT)
  await page.getByRole('status', { name: 'Loading BytePrism' }).waitFor({ state: 'hidden' })
}

/** Every panel has its answer, and has finished drawing. */
async function settled(page) {
  await page.waitForFunction(() => document.querySelectorAll('[aria-busy="true"]').length === 0 && document.querySelector('[data-panel-state]'), null, WAIT)
  await page.waitForTimeout(700)
}

async function demo(path = '/dashboards', options) {
  const page = await open(options)
  await page.goto(path)
  await page.getByRole('button', { name: 'Try the demo' }).click()
  await ready(page)
  return page
}

async function shot(page, name, target = page, options = {}) {
  if (!options.keepMouse) await page.mouse.move(0, 0)
  await target.screenshot({ path: `${OUT}${name}.jpg`, type: 'jpeg', quality: 88, ...options.screenshot })
}

async function command(page, text) {
  await page.keyboard.press('Control+k')
  await page.getByRole('textbox', { name: 'Command' }).fill(text)
  await page.keyboard.press('Enter')
}

const openBoard = (page, label) => page.getByLabel('Dashboard', { exact: true }).selectOption({ label })
const chat = (page) => page.getByRole('complementary', { name: 'Assistant' })
const log = (page) => chat(page).getByRole('log')
const tile = (page, title) => page.getByRole('group', { name: new RegExp(`^${title},`) })

async function ask(page, text) {
  await page.getByLabel('Ask about your fleet or describe a panel').fill(text)
  await page.keyboard.press('Enter')
  await chat(page).waitFor()
}

async function say(page, text) {
  await chat(page).getByRole('textbox', { name: 'Message' }).fill(text)
  await page.keyboard.press('Enter')
}

async function signIn(page, email, password) {
  await page.getByLabel('Email', { exact: true }).fill(email)
  await page.getByLabel('Password', { exact: true }).fill(password)
  await page.getByRole('button', { name: 'Sign in', exact: true }).click()
}

/** Calls the API as a separate visitor: signs in, then runs the actions given. */
async function api(email, password, actions = []) {
  const context = await browser.newContext({ baseURL: BASE, extraHTTPHeaders: { origin: BASE, 'x-forwarded-for': address() } })
  const post = async (action, data) => {
    const response = await context.request.post(`/api/auth?action=${action}`, { data })
    if (!response.ok()) throw new Error(`${action}: ${response.status()}`)
    return response.json()
  }
  await post('login', { email, password })
  const replies = []
  for (const [action, data] of actions) replies.push(await post(action, data))
  await context.close()
  return replies
}

const asAdmin = (actions) => api('admin@byteprism.com', 'admin', actions)

/** An account whose own password is already chosen. */
async function account(email) {
  const [{ password }] = await asAdmin([['add-user', { email, role: 'user' }]])
  await api(email, password, [['password', { current: password, next: PASSWORD }]])
}

const view = (name, id) => async (file) => {
  const page = await demo(`/dashboards?fleet=zypp-del&range=6h&view=${id}`, name === 'dark' ? { theme: 'dark' } : {})
  await settled(page)
  await shot(page, file)
  return page
}

const board = (label) => async (file) => {
  const page = await demo()
  await openBoard(page, label)
  await page.getByRole('heading', { level: 1, name: label }).waitFor()
  await settled(page)
  await shot(page, file)
  return page
}

// ---- the pictures ----------------------------------------------------------

const SHOTS = {
  '01-sign-in': async (file) => {
    const page = await open()
    await page.goto('/login')
    await page.getByRole('heading', { name: 'Sign in to BytePrism' }).waitFor()
    await page.waitForLoadState('networkidle')
    await shot(page, file)
    return page
  },
  '02-board': view('light', 'board'),
  '03-orbit': view('light', 'orbit'),
  '04-ledger': view('light', 'ledger'),
  '05-topology': view('light', 'topology'),
  '06-board-full': async (file) => {
    const page = await demo('/dashboards?fleet=zypp-del&range=6h&view=board', { size: { width: 1440, height: 5200 } })
    await settled(page)
    // Cut off below the last panel.
    const bottom = await page.locator('[data-panel-state]').evaluateAll((all) => Math.max(...all.map((el) => el.getBoundingClientRect().bottom)))
    await shot(page, file, page, { screenshot: { clip: { x: 0, y: 0, width: 1440, height: Math.min(5200, Math.ceil(bottom) + 24) } } })
    return page
  },
  '07-battery-health': board('Battery Health'),
  '08-truck-operations': board('Truck Operations'),
  '09-ota-rollout': board('OTA Rollout'),
  '10-platform-health': board('Platform Health & Ingest'),
  '11-map': async (file) => {
    const page = await demo()
    await openBoard(page, 'National Freight')
    await page.getByRole('group', { name: /Map of India with 300 devices/ }).waitFor()
    await page.getByRole('combobox', { name: 'Find a device' }).fill('FREIGHT-IND-0001')
    await page.locator('[data-trail]').first().waitFor({ state: 'attached' })
    await settled(page)
    await shot(page, file)
    return page
  },
  '12-device-view': async (file) => {
    const page = await demo()
    await settled(page)
    // A bare id: a device that is not reporting has its state after it.
    await page.getByRole('combobox', { name: 'Device', exact: true }).click()
    await page.getByRole('option', { name: /^ZYPP-DEL-\d+$/ }).first().click()
    await page.getByRole('button', { name: 'Back to fleet' }).waitFor()
    await settled(page)
    await shot(page, file)
    return page
  },
  '13-panel-editor': async (file) => {
    const page = await demo()
    await settled(page)
    await tile(page, 'Pack temperature by model').hover()
    await page.getByRole('button', { name: 'More options for Pack temperature by model' }).click()
    await page.getByRole('menuitem', { name: 'Edit' }).click()
    await page.getByRole('dialog', { name: /^Edit / }).waitFor()
    await settled(page)
    await shot(page, file)
    return page
  },
  '14-expanded-panel': async (file) => {
    const page = await demo()
    await settled(page)
    await page.getByRole('button', { name: 'Expand Pack temperature by model' }).click()
    await page.getByRole('dialog', { name: /expanded view/ }).waitFor()
    await settled(page)
    await shot(page, file)
    return page
  },
  '15-command-palette': async (file) => {
    const page = await demo()
    await settled(page)
    await page.keyboard.press('Control+k')
    await page.getByRole('dialog', { name: 'Command palette' }).waitFor()
    await shot(page, file)
    return page
  },
  '16-help-and-guide': async (file) => {
    const page = await demo('/dashboards', { tips: true })
    await page.getByRole('button', { name: 'Walk me through it' }).click()
    const guide = page.getByRole('region', { name: 'Guide' })
    await guide.getByRole('button', { name: 'Find a problem' }).click()
    await guide.getByRole('heading', { name: /1 of 3/ }).waitFor()
    await page.getByRole('button', { name: 'Help', exact: true }).click()
    await page.getByRole('complementary', { name: 'Help' }).waitFor()
    await settled(page)
    await shot(page, file)
    return page
  },
  '17-dark-theme': view('dark', 'board'),
  '18-tablet': async (file) => {
    const page = await demo('/dashboards', { size: { width: 820, height: 1180 } })
    await settled(page)
    await shot(page, file)
    return page
  },

  '19-assistant-preview': async (file) => {
    const page = await demo()
    await ask(page, 'pack voltage for the last 6 hours')
    await chat(page).getByRole('button', { name: /^Add to dashboard/ }).waitFor()
    await say(page, 'by model')
    await chat(page).getByText('Grouped by model', { exact: true }).waitFor()
    await settled(page)
    await shot(page, file)
    return page
  },
  '20-assistant-answer': async (file) => {
    const page = await demo()
    await ask(page, 'which scooters have the hottest battery?')
    await log(page).getByRole('list', { name: 'Highest 5 devices' }).waitFor()
    await settled(page)
    await shot(page, file)
    return page
  },
  '21-assistant-clarify': async (file) => {
    const page = await demo()
    await ask(page, 'show me temperature')
    await log(page).getByRole('button').first().waitFor()
    await settled(page)
    await shot(page, file)
    return page
  },
  '22-assistant-investigate': async (file) => {
    const page = await demo()
    await settled(page)
    await tile(page, 'Pack temperature by model').getByRole('button', { name: /^Investigate/ }).press('Enter')
    await log(page).getByText(/^Pack temperature by model/).waitFor()
    await settled(page)
    await shot(page, file)
    return page
  },
  '23-assistant-delete': async (file) => {
    const page = await demo()
    await ask(page, 'delete pack temperature by model')
    await chat(page).getByRole('button', { name: /^Delete panel/ }).waitFor()
    await settled(page)
    await shot(page, file)
    return page
  },

  '24-stale': async (file) => {
    const page = await demo()
    await openBoard(page, 'Battery Health')
    await settled(page)
    // The first device the demo data left silent.
    const device = page.getByRole('combobox', { name: 'Device', exact: true })
    await device.click()
    await device.fill('stale')
    await page.getByRole('option', { name: /stale/ }).first().click()
    await settled(page)
    await page.getByText(/stale · last data/).first().waitFor()
    await shot(page, file)
    return page
  },
  '25-loading': async (file) => {
    const page = await demo()
    await settled(page)
    // Never answered, so the picture cannot miss it.
    await page.route('**/api/query*', () => {})
    await openBoard(page, 'Battery Health')
    await page.locator('[data-panel-state="loading"]').nth(3).waitFor()
    await shot(page, file)
    return page
  },
  '26-empty-window': async (file) => {
    const page = await demo()
    await settled(page)
    await command(page, 'every panel with no data')
    await openBoard(page, 'Battery Health')
    await page.getByText('No readings in this window').nth(3).waitFor()
    await shot(page, file)
    return page
  },
  '27-empty-stream': async (file) => {
    const page = await demo()
    await openBoard(page, 'Truck Operations')
    await page.getByLabel('Fleet', { exact: true }).selectOption('zypp-del')
    await page.getByText("This fleet doesn't send this stream").first().waitFor()
    await settled(page)
    await shot(page, file)
    return page
  },
  '28-panel-error': async (file) => {
    const page = await demo()
    await settled(page)
    await page.route('**/api/query*', (route) =>
      route.fulfill({ status: 503, contentType: 'application/json', body: '{"error":"unavailable","code":"db_unavailable","ref":"7f3a91c2"}' }),
    )
    await openBoard(page, 'Battery Health')
    await page.locator('[data-panel-state="error"]').nth(3).waitFor()
    await settled(page)
    await shot(page, file)
    return page
  },
  '29-refresh-failed': async (file) => {
    const page = await demo()
    await openBoard(page, 'Battery Health')
    await settled(page)
    await page.route('**/api/query*', (route) => route.abort())
    // The next live refresh, up to 30 seconds away, is the one that fails.
    await page.getByText(/Couldn’t refresh/).nth(3).waitFor()
    await shot(page, file)
    return page
  },
  '30-not-found': async (file) => {
    const page = await demo()
    await page.goto('/reports/monthly')
    await ready(page)
    await page.getByRole('heading', { name: 'This page stopped reporting.' }).waitFor()
    await shot(page, file)
    return page
  },
  '31-server-unavailable': async (file) => {
    const page = await demo()
    await page.route('**/api/catalog*', (route) =>
      route.fulfill({ status: 503, contentType: 'application/json', body: '{"error":"unavailable","code":"db_unavailable","ref":"7f3a91c2"}' }),
    )
    await page.reload()
    await page.getByRole('heading', { name: 'The server is on charge.' }).waitFor()
    await shot(page, file)
    return page
  },
  '32-session-ended': async (file) => {
    await account('priya@fleet.test')
    const page = await open()
    await page.goto('/login')
    await signIn(page, 'priya@fleet.test', PASSWORD)
    await ready(page)
    await settled(page)
    await page.context().clearCookies()
    await tile(page, 'Average charge').hover()
    await page.getByRole('button', { name: 'More options for Average charge' }).click()
    await page.getByRole('menuitem', { name: 'Delete Average charge' }).click()
    await page.getByRole('dialog', { name: 'Your session has parked itself.' }).waitFor()
    await shot(page, file)
    return page
  },
  '33-sign-in-refused': async (file) => {
    const page = await open()
    await page.goto('/login')
    await signIn(page, 'someone@fleet.test', PASSWORD)
    await page.getByRole('alert').getByText('Email or password is wrong.').waitFor()
    await shot(page, file)
    return page
  },

  // One after another: they share the accounts and the history they show.
  '34-users': async (file) => {
    const page = await open()
    await page.goto('/users')
    await signIn(page, 'admin@byteprism.com', 'admin')
    await page.getByRole('heading', { name: 'Users', level: 1 }).waitFor()
    await ready(page)
    await account('ravi@fleet.test')
    await asAdmin([['add-user', { email: 'meera@fleet.test', role: 'admin' }]])
    await page.reload()
    await ready(page)
    await page.getByRole('button', { name: 'Disable ravi@fleet.test' }).click()
    await page.getByRole('button', { name: 'Confirm disable' }).click()
    await page.getByText('ravi@fleet.test is disabled.').waitFor()
    await shot(page, file)

    const add = page.getByRole('form', { name: 'Add user' })
    await add.getByLabel('Email').fill('arjun@fleet.test')
    await add.getByRole('button', { name: 'Add user' }).click()
    const status = page.getByRole('status').filter({ hasText: 'Temporary password for arjun@fleet.test' })
    const temporary = await status.locator('code').textContent()
    await shot(page, '35-add-user')

    const theirs = await open()
    await theirs.goto('/login')
    await signIn(theirs, 'arjun@fleet.test', temporary)
    await theirs.getByRole('heading', { name: 'Choose your password' }).waitFor()
    await shot(theirs, '36-choose-password')

    await theirs.context().clearCookies()
    await theirs.goto('/login')
    await signIn(theirs, 'ravi@fleet.test', PASSWORD)
    await theirs.getByRole('alert').getByText(/This account is disabled/).waitFor()
    await shot(theirs, '37-account-disabled')
    await theirs.context().close()
    return page
  },
}

// ---- run -------------------------------------------------------------------

const queue = Object.entries(SHOTS).filter(([name]) => wanted.length === 0 || wanted.some((w) => name.includes(w)))
const failed = []

/** The first visit builds the app and fills the database; done once, on its own,
 *  or every early picture would time out waiting for it. */
async function warmUp() {
  const page = await demo()
  await settled(page)
  await page.context().close()
}

async function worker() {
  for (let next = queue.shift(); next; next = queue.shift()) {
    const [name, take] = next
    try {
      const page = await take(name)
      await page.context().close()
      console.log('wrote', name)
    } catch (error) {
      failed.push(name)
      console.error('FAILED', name, String(error).split('\n').slice(0, 3).join(' '))
    }
  }
}

try {
  await warmUp()
  await Promise.all(Array.from({ length: AT_ONCE }, worker))
} finally {
  await browser.close()
  await server.close()
}
if (failed.length > 0) {
  console.error(`${failed.length} not captured: ${failed.join(', ')}`)
  process.exitCode = 1
}
