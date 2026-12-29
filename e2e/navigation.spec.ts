/**
 * Leaving a board that is still loading. The address used to change while the
 * dashboard stayed on screen, for as long as its panels kept updating.
 */

import { expect, test } from '@playwright/test'
import { createAccount, TEST_PASSWORD, waitForApp, withoutModel } from './fixtures'

test('on a slow machine a link opens its page while the board is still loading', async ({ page, baseURL }) => {
  await withoutModel(page)
  const email = await createAccount(baseURL!)
  await page.goto('/login')
  await page.getByLabel('Email', { exact: true }).fill(email)
  await page.getByLabel('Password', { exact: true }).fill(TEST_PASSWORD)
  await page.getByRole('button', { name: 'Sign in', exact: true }).click()
  await waitForApp(page)

  // The fault only shows when drawing the board keeps the browser busy.
  const devtools = await page.context().newCDPSession(page)
  await devtools.send('Emulation.setCPUThrottlingRate', { rate: 4 })
  await page.getByRole('link', { name: 'Password' }).click()
  await expect(page).toHaveURL(/\/account\/password$/)
  await expect(page.getByLabel('Current password')).toBeVisible()
})
