/**
 * The gate. Everything else assumes this works.
 */

import { expect, test } from '@playwright/test'
import { newEmail, signIn, TEST_PASSWORD, waitForApp } from './fixtures'

test.describe('authentication', () => {
  test('an unauthenticated visit is sent to login and returned to the exact page it asked for', async ({ page }) => {
    // /dashboards alone is also where a bare sign-in lands by default, so it
    // cannot tell a working redirect-back from a broken one that always goes
    // to the default page. A URL with its own query string can.
    await page.goto('/dashboards?range=24h&device=ZYPP-DEL-0003')

    await expect(page.getByRole('heading', { name: 'Sign in to BytePrism' })).toBeVisible()

    await page.getByRole('button', { name: 'Create an account' }).click()
    await page.getByLabel('Email', { exact: true }).fill(newEmail())
    await page.getByLabel('Password', { exact: true }).fill(TEST_PASSWORD)
    await page.getByRole('button', { name: 'Create account', exact: true }).click()

    await expect(page).toHaveURL(/\/dashboards\?/)
    await expect(page).toHaveURL(/range=24h/)
    await expect(page).toHaveURL(/device=ZYPP-DEL-0003/)
    await expect(page.getByRole('heading', { name: 'Fleet Overview' })).toBeVisible()
    await expect(page.getByRole('button', { name: '24h' })).toHaveAttribute('aria-pressed', 'true')
    // The control shows the device's label, which adds its status when it is not live.
    await expect(page.getByLabel('Device', { exact: true })).toHaveValue(/^ZYPP-DEL-0003/)
  })

  test('a malformed email never reaches the dashboard', async ({ page }) => {
    await page.goto('/login')

    await page.getByLabel('Email', { exact: true }).fill('not-an-email')
    await page.getByLabel('Password', { exact: true }).fill('demo')
    await page.getByRole('button', { name: 'Sign in', exact: true }).click()

    await expect(page.getByLabel('Email', { exact: true })).toHaveAttribute('aria-invalid', 'true')
    await expect(page.getByText('Enter a valid email address.')).toBeVisible()
    await expect(page).toHaveURL(/\/login/)
  })

  test('an account keeps its work across signing out and in again', async ({ page }) => {
    const email = newEmail()
    await page.goto('/login')
    await page.getByRole('button', { name: 'Create an account' }).click()
    await page.getByLabel('Email', { exact: true }).fill(email)
    await page.getByLabel('Password', { exact: true }).fill(TEST_PASSWORD)
    await page.getByRole('button', { name: 'Create account', exact: true }).click()
    await waitForApp(page)

    const saved = page.waitForResponse((r) => r.url().includes('kind=preferences') && r.request().method() === 'PUT')
    await page.getByRole('button', { name: 'Collapse navigation' }).click()
    await saved
    // Signing out loads a fresh page; wait for it before touching storage.
    const reloaded = page.waitForEvent('load')
    await page.getByRole('button', { name: 'Log out' }).click()
    await reloaded
    await expect(page.getByRole('heading', { name: 'Sign in to BytePrism' })).toBeVisible()

    // A second browser has no local copy: what it shows came from the account.
    await page.evaluate(() => localStorage.removeItem('byteprism.sidebarCollapsed'))
    await page.getByLabel('Email', { exact: true }).fill(email)
    await page.getByLabel('Password', { exact: true }).fill(TEST_PASSWORD)
    await page.getByRole('button', { name: 'Sign in', exact: true }).click()
    await waitForApp(page)
    await expect(page.getByRole('button', { name: 'Expand navigation' })).toBeVisible()
  })

  test('a wrong password is refused', async ({ page }) => {
    await page.goto('/login')
    await page.getByLabel('Email', { exact: true }).fill(newEmail())
    await page.getByLabel('Password', { exact: true }).fill(TEST_PASSWORD)
    await page.getByRole('button', { name: 'Sign in', exact: true }).click()
    await expect(page.getByRole('alert')).toHaveText('Email or password is wrong.')
    await expect(page).toHaveURL(/\/login/)
  })

  test('a signed-in session survives a reload', async ({ page }) => {
    await signIn(page)
    await page.reload()
    await waitForApp(page)

    await expect(page.getByRole('heading', { name: 'Fleet Overview' })).toBeVisible()
    await expect(page).not.toHaveURL(/\/login/)
  })
})
