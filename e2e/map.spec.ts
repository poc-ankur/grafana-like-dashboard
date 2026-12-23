import { expect, test } from '@playwright/test'
import { signIn } from './fixtures'

test('National Freight: the map plays history, selects a truck and opens it', async ({ page }) => {
  await signIn(page)
  await page.getByLabel('Dashboard', { exact: true }).selectOption({ label: 'National Freight' })
  await expect(page.getByLabel('Project', { exact: true })).toHaveValue('freight-ind')

  const map = page.getByRole('group', { name: /Map of India with 300 devices/ })
  await expect(map).toBeVisible()
  await expect(page.getByText('Boundaries: DataMeet, CC BY 4.0')).toBeVisible()

  await page.getByRole('button', { name: 'Play history' }).click()
  await expect(page.getByRole('button', { name: 'Back to live' })).toBeVisible()
  await page.getByRole('button', { name: 'Back to live' }).click()

  await page.getByRole('combobox', { name: 'Find a device' }).fill('FREIGHT-IND-0001')
  await expect(page.locator('[data-trail]').first()).toBeAttached()
  await page.getByRole('button', { name: 'Open device' }).click()
  await expect(page).toHaveURL(/device=FREIGHT-IND-0001/)
})
