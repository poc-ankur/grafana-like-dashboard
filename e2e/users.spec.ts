/** An admin lets someone in, shuts them out, lets them back and removes them. */

import { expect, test, type Page } from '@playwright/test'
import { newEmail, waitForApp, withoutModel } from './fixtures'

test('add, first sign-in, disable, enable and delete', async ({ page, browser }) => {
  const email = newEmail()
  await withoutModel(page)
  const signIn = async (on: Page, who: string, password: string) => {
    await on.getByLabel('Email', { exact: true }).fill(who)
    await on.getByLabel('Password', { exact: true }).fill(password)
    await on.getByRole('button', { name: 'Sign in', exact: true }).click()
  }

  await page.goto('/users')
  await signIn(page, 'admin@byteprism.com', 'admin')
  // A view picked away from the dashboard opens it.
  await expect(page.locator('.app-shell')).not.toHaveAttribute('inert', { timeout: 15_000 })
  await page.getByRole('button', { name: 'Orbit' }).click()
  await expect(page).toHaveURL(/\/dashboards\?.*view=orbit/)
  await page.goto('/users')
  const add = page.getByRole('form', { name: 'Add user' })
  await add.getByLabel('Email').fill(email)
  await add.getByRole('button', { name: 'Add user' }).click()
  const temporary = (await page.getByRole('status').filter({ hasText: `Temporary password for ${email}` }).locator('code').textContent())!

  // The new user, in a browser of their own.
  const theirs = await browser.newContext()
  const user = await theirs.newPage()
  await withoutModel(user)
  await user.goto('/dashboards')
  await signIn(user, email, temporary)
  const choose = user.getByRole('heading', { name: 'Choose your password' })
  await expect(choose).toBeVisible()
  // No address leads around it, and a reload does not either.
  await user.goto('/dashboards')
  await expect(choose).toBeVisible()
  await user.getByLabel('Temporary password').fill(temporary)
  await user.getByLabel('New password', { exact: true }).fill('their own password')
  await user.getByLabel('Repeat new password').fill('their own password')
  await user.getByRole('button', { name: 'Save and continue' }).click()
  await waitForApp(user)

  await page.getByRole('button', { name: `Disable ${email}` }).click()
  await page.getByRole('button', { name: 'Confirm disable' }).click()
  await expect(page.getByText(`${email} is disabled.`)).toBeVisible()
  await user.goto('/login')
  await signIn(user, email, 'their own password')
  await expect(user.getByRole('alert')).toHaveText('This account is disabled. Contact your admin.')

  await page.getByRole('button', { name: `Enable ${email}` }).click()
  await expect(page.getByText(`${email} is enabled.`)).toBeVisible()
  await user.getByRole('button', { name: 'Sign in', exact: true }).click()
  await waitForApp(user)

  await page.getByRole('button', { name: `Delete ${email}` }).click()
  await page.getByLabel(`Type ${email} to delete it.`).fill(email)
  await page.getByRole('button', { name: 'Delete user' }).click()
  await expect(page.getByText(`${email} was deleted.`)).toBeVisible()
  await expect(page.getByRole('list', { name: 'History' }).getByText(`admin@byteprism.com deleted ${email}`)).toBeVisible()
  await theirs.close()
})
