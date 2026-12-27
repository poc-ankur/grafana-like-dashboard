/** What the user meets when the API refuses or is away: work is kept, and the
 *  app comes back without a reload. */

import { expect, test } from '@playwright/test'
import { newEmail, panel, signIn, TEST_PASSWORD, waitForApp } from './fixtures'

test('a session that ends mid-work asks for a sign-in, and the change made meanwhile is saved', async ({ page, context }) => {
  await page.goto('/login')
  await page.getByRole('button', { name: 'Create an account' }).click()
  await page.getByLabel('Email', { exact: true }).fill(newEmail())
  await page.getByLabel('Password', { exact: true }).fill(TEST_PASSWORD)
  await page.getByRole('button', { name: 'Create account', exact: true }).click()
  await waitForApp(page)

  await context.clearCookies()
  const name = await page.getByRole('group', { name: /, row \d+, column \d+/ }).first().getAttribute('aria-label')
  const title = (name ?? '').split(',')[0]!
  await panel(page, title).hover()
  await page.getByRole('button', { name: `More options for ${title}` }).click()
  await page.getByRole('menuitem', { name: `Delete ${title}` }).click()

  const dialog = page.getByRole('dialog', { name: 'Your session has parked itself.' })
  await expect(dialog).toBeVisible()
  const saved = page.waitForResponse((r) => r.url().includes('kind=dashboards') && r.request().method() === 'PUT' && r.ok())
  await dialog.getByLabel('Password').fill(TEST_PASSWORD)
  await dialog.getByRole('button', { name: 'Sign in' }).click()
  await saved
  await expect(dialog).toBeHidden()

  await page.reload()
  await waitForApp(page)
  await expect(panel(page, title)).toHaveCount(0)
})

test('an outage at start-up is named, and Try again opens the app once it is over', async ({ page }) => {
  await signIn(page)
  await page.route('**/api/catalog*', (route) => route.fulfill({ status: 503, contentType: 'application/json', body: '{"error":"unavailable","code":"db_unavailable","ref":"7f3a91c2"}' }))
  await page.reload()

  await expect(page.getByRole('heading', { name: 'The server is on charge.' })).toBeVisible()
  await expect(page.getByRole('alert')).toContainText('7f3a91c2')
  await page.unroute('**/api/catalog*')
  await page.getByRole('button', { name: 'Try again' }).click()
  await waitForApp(page)
})
