/**
 * The gate. Everything else assumes this works.
 */

import { expect, test } from '@playwright/test'
import { signIn, TEST_USER, waitForApp } from './fixtures'

test.describe('authentication', () => {
  test('an unauthenticated visit is sent to login and returned to the exact page it asked for', async ({ page }) => {
    // /dashboards alone is also where a bare sign-in lands by default, so it
    // cannot tell a working redirect-back from a broken one that always goes
    // to the default page. A URL with its own query string can.
    await page.goto('/dashboards?range=24h&device=ZYPP-DEL-0003')

    await expect(page.getByRole('heading', { name: 'Sign in to BytePrism' })).toBeVisible()

    await page.getByLabel('Email', { exact: true }).fill(TEST_USER)
    await page.getByLabel('Password', { exact: true }).fill('demo')
    await page.getByRole('button', { name: 'Sign in', exact: true }).click()

    await expect(page).toHaveURL(/\/dashboards\?/)
    await expect(page).toHaveURL(/range=24h/)
    await expect(page).toHaveURL(/device=ZYPP-DEL-0003/)
    await expect(page.getByRole('heading', { name: 'Fleet overview' })).toBeVisible()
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

  test('a signed-in session survives a reload', async ({ page }) => {
    await signIn(page)
    await page.reload()
    await waitForApp(page)

    await expect(page.getByRole('heading', { name: 'Fleet overview' })).toBeVisible()
    await expect(page).not.toHaveURL(/\/login/)
  })
})
