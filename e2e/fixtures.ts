/**
 * Shared E2E helpers.
 *
 * Sign-in is the precondition for every journey, so it lives here rather than
 * being retyped. It goes through the real page — not a storage injection —
 * because the route guard and the redirect-back behaviour are part of what
 * these tests cover.
 */

import { expect, request, type Page } from '@playwright/test'

export const TEST_PASSWORD = 'correct horse battery'

/** An account nobody else has: the e2e database starts empty and is shared by all workers. */
export const newEmail = () => `e2e-${Date.now()}-${Math.floor(Math.random() * 1e9)}@fleet.test`

/**
 * An account ready to sign in with TEST_PASSWORD, made the only way there is:
 * the admin adds it, and its temporary password is replaced. Done over the API,
 * apart from the page's own cookies.
 */
export async function createAccount(baseURL: string): Promise<string> {
  const email = newEmail()
  // Its own address, so many tests do not add up to one sign-in limit.
  const octet = () => Math.floor(Math.random() * 250) + 1
  const api = await request.newContext({ baseURL, extraHTTPHeaders: { origin: baseURL, 'x-forwarded-for': `10.${octet()}.${octet()}.${octet()}` } })
  const post = async (action: string, data: object) => {
    const response = await api.post(`/api/auth?action=${action}`, { data })
    expect(response.ok(), `${action}: ${response.status()}`).toBe(true)
    return response.json()
  }
  await post('login', { email: 'admin@byteprism.com', password: 'admin' })
  const { password } = await post('add-user', { email, role: 'user' })
  await post('login', { email, password })
  await post('password', { current: password, next: TEST_PASSWORD })
  await api.dispose()
  return email
}

/**
 * The ask bar must behave the same on every machine, so the tests never reach a
 * real model. A developer's .env.local (or a CI secret) may hold a key, and the
 * dev server would then answer through it: results that vary, a network
 * dependency, and the free daily quota spent on every run. Answering
 * "not configured" is what the app gets with no key, so it uses its recorded
 * prompts and local grammar, which is what these tests describe.
 */
export async function withoutModel(page: Page): Promise<void> {
  await page.route('**/api/assistant', (route) => route.fulfill({ status: 503, contentType: 'application/json', body: '{"error":"not configured","code":"not_configured"}' }))
}

/**
 * A browser that has been here before and wants no tips. The first-visit cards
 * push the page down and a tip can cover part of it, so a test that is not about
 * them must not meet them. Keys from src/app/guideStore.ts.
 */
async function asReturningUser(page: Page): Promise<void> {
  await page.addInitScript(() => {
    localStorage.setItem('byteprism.welcomeSeen', '1')
    localStorage.setItem('byteprism.tipsOff', '1')
  })
}

/** Signs in through the form and waits for the dashboard to be interactive. */
export async function signIn(page: Page, path = '/dashboards', { firstVisit = false } = {}): Promise<void> {
  if (!firstVisit) await asReturningUser(page)
  await withoutModel(page)
  await page.goto(path)

  // The guard sends an unauthenticated visit to /login.
  await expect(page.getByRole('heading', { name: 'Sign in to BytePrism' })).toBeVisible()

  // A private demo workspace: nothing another test saved is in it.
  await page.getByRole('button', { name: 'Try the demo' }).click()

  await waitForApp(page)
}

/**
 * The app is ready once the boot screen is gone and the saved dashboard has
 * been restored. Needed after a reload as well as after sign-in: the boot
 * screen lingers longer when the machine is busy (parallel workers), so a
 * check that only looks for the heading can run before the app is usable.
 *
 * The app is inert under the boot screen. A click waits for that by itself, but
 * a key press or focus() does not: it goes nowhere, and the test fails later on
 * something else. The boot screen may also not be up yet when it is looked for,
 * so its absence alone proves nothing.
 */
export async function waitForApp(page: Page): Promise<void> {
  await expect(page.locator('.app-shell')).not.toHaveAttribute('inert', { timeout: 15_000 })
  await expect(page.getByRole('status', { name: 'Loading BytePrism' })).toBeHidden({ timeout: 15_000 })
  await expect(page.getByRole('heading', { name: 'Fleet Overview' })).toBeVisible()
  await expect(page.getByText('Restoring your dashboard…')).toBeHidden()
}

/** Every panel renders as a labelled group; the label starts with its title. */
export function panel(page: Page, title: string) {
  return page.getByRole('group', { name: new RegExp(`^${escapeRegExp(title)},`) })
}

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
}

/**
 * How long to wait for something that appears only once a query has answered.
 * The Orbit and Ledger chrome shows "Loading fleet health…" until its first
 * queries return, and on the dev server those queue behind a whole board of
 * panels, so with parallel workers on a busy machine they can
 * pass even the suite's 10s default while the page is perfectly healthy (the
 * same tests pass alone in ~7s, and failed identically before any recent change).
 */
export const DATA_READY = { timeout: 25_000 }
