/** An account holder changes their password; the admin resets someone's. */

import { expect, test } from '@playwright/test'
import { newEmail, TEST_PASSWORD, waitForApp, withoutModel } from './fixtures'

test('a password can be changed, and an admin can reset one', async ({ page }) => {
  await withoutModel(page)
  const email = newEmail()
  const submit = () => page.getByRole('button', { name: 'Sign in', exact: true }).click()
  const signInAs = async (who: string, password: string) => {
    await page.getByLabel('Email', { exact: true }).fill(who)
    await page.getByLabel('Password', { exact: true }).fill(password)
    await submit()
    await waitForApp(page)
  }
  const logOut = async () => {
    await page.getByRole('button', { name: 'Log out' }).click()
    await expect(page.getByRole('heading', { name: 'Sign in to BytePrism' })).toBeVisible()
  }

  await page.goto('/login')
  await page.getByRole('button', { name: 'Create an account' }).click()
  await page.getByLabel('Email', { exact: true }).fill(email)
  await page.getByLabel('Password', { exact: true }).fill(TEST_PASSWORD)
  await page.getByRole('button', { name: 'Create account' }).click()
  await waitForApp(page)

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
  await signInAs('admin@byteprism.com', 'admin')
  await page.getByRole('link', { name: 'Users' }).click()
  await page.getByRole('button', { name: `Reset password for ${email}` }).click()
  await page.getByRole('button', { name: 'Confirm reset' }).click()
  await expect(page.getByText(`Temporary password for ${email}`)).toBeVisible()
})
