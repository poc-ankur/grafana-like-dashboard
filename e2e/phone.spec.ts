/**
 * Getting around on a phone. The sidebar is a drawer there, so choosing a view,
 * Help's pointing and the walkthrough all have to go through it.
 */

import { expect, test } from '@playwright/test'
import { DATA_READY, signIn } from './fixtures'

test.use({ viewport: { width: 375, height: 812 }, hasTouch: true, isMobile: true })

test('the page has the full width, and the menu switches view', async ({ page }) => {
  await signIn(page)
  const main = (await page.locator('#main-content').boundingBox())!
  expect(main.x).toBe(0)
  expect(main.width).toBe(375)

  await page.getByRole('button', { name: 'Menu' }).tap()
  const menu = page.getByRole('dialog', { name: 'Menu' })
  await expect(menu).toBeVisible()
  await menu.getByRole('button', { name: 'Ledger' }).tap()
  await expect(menu).toBeHidden()
  await expect(page).toHaveURL(/view=ledger/)
  await expect(page.getByRole('button', { name: 'Menu' })).toBeFocused()

  await page.getByRole('button', { name: 'Menu' }).tap()
  await page.touchscreen.tap(365, 400)
  await expect(menu).toBeHidden()
  expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(0)
})

test('Help can point at a control that is in the menu', async ({ page }) => {
  await signIn(page)
  await page.getByRole('button', { name: 'Menu' }).tap()
  await page.getByRole('button', { name: 'Help', exact: true }).tap()
  const help = page.getByRole('complementary', { name: 'Help' })
  await help.getByRole('searchbox').fill('four views')
  await help.getByRole('button', { name: /^Show me: .*views/i }).tap()
  await expect(page.getByRole('dialog', { name: 'Menu' }).getByRole('group', { name: 'Dashboard view' })).toBeVisible()
})

test('a walkthrough step in the menu opens it once, and lets the user close it', async ({ page }) => {
  await signIn(page, '/dashboards', { firstVisit: true })
  await page.getByRole('button', { name: 'Walk me through it' }).tap()
  const guide = page.getByRole('region', { name: 'Guide' })
  await guide.getByRole('button', { name: 'Build a dashboard' }).tap()
  const menu = page.getByRole('dialog', { name: 'Menu' })
  await expect(async () => {
    if (!(await guide.getByRole('heading', { name: /^Four views/ }).isVisible())) await guide.getByRole('button', { name: /^(Skip step|Next)$/ }).tap({ timeout: 1_000 })
    await expect(menu).toBeVisible({ timeout: 1_000 })
  }).toPass(DATA_READY)

  await page.keyboard.press('Escape')
  await expect(menu).toBeHidden()
  // Longer than the walkthrough's own look at the page.
  await page.waitForTimeout(1_000)
  await expect(menu).toBeHidden()
})
