/** An account holder changes their password; the admin resets someone's. */

import { expect, test } from '@playwright/test'
import { createAccount, TEST_PASSWORD, waitForApp, withoutModel } from './fixtures'

test('a password can be changed, and an admin can reset one', async ({ page, baseURL }) => {
  await withoutModel(page)
  const email = await createAccount(baseURL!)
  const submit = () => page.getByRole('button', { name: 'Sign in', exact: true }).click()
  const signInAs = async (who: string, password: string) => {
    await page.getByLabel('Email', { exact: true }).fill(who)
    await page.getByLabel('Password', { exact: true }).fill(password)
    await submit()
    await waitForApp(page)
  }
  const logOut = async () => {
    // Logging out ends in a reload, after the sign-in page is already showing.
    // Going elsewhere before it has finished sometimes hung.
    const reloaded = page.waitForEvent('load')
    await page.getByRole('button', { name: 'Log out' }).click()
    await reloaded
    await expect(page.getByRole('heading', { name: 'Sign in to BytePrism' })).toBeVisible()
  }

  await page.goto('/login')
  await signInAs(email, TEST_PASSWORD)

  await page.getByRole('link', { name: 'Password' }).click()
  await page.getByLabel('Current password').fill(TEST_PASSWORD)
  await page.getByLabel('New password', { exact: true }).fill('a brand new one')
  await page.getByLabel('Repeat new password').fill('a brand new one')
  await page.getByRole('button', { name: 'Change password' }).click()
  await expect(page.getByText('Your password was changed.')).toBeVisible()

  await logOut()
  await page.goto('/dashboards')
  await signInAs(email, 'a brand new one')
  await expect(page.getByRole('link', { name: 'Users' })).toHaveCount(0)

  await logOut()
  // Straight to the screen under test: a click from a board still loading can
  // wait a long time for the browser when every worker is drawing one.
  await page.goto('/users')
  await page.getByLabel('Email', { exact: true }).fill('admin@byteprism.com')
  await page.getByLabel('Password', { exact: true }).fill('admin')
  await submit()
  await page.getByRole('button', { name: `Reset password for ${email}` }).click()
  await page.getByRole('button', { name: 'Confirm reset' }).click()
  await expect(page.getByText(`Temporary password for ${email}`)).toBeVisible()
})
