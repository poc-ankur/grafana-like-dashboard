/**
 * Tablet layout — the primary persona is a service engineer on a tablet. At
 * 768px the sidebar must collapse to a rail and no view may scroll the page
 * sideways or lay text over its own hero (UI audit A1/A2).
 */

import { expect, test } from '@playwright/test'
import { DATA_READY, signIn } from './fixtures'

test.use({ viewport: { width: 768, height: 1024 } })

for (const view of ['Orbit', 'Ledger', 'Topology', 'Board']) {
  test(`${view} does not scroll sideways at tablet width`, async ({ page }) => {
    await signIn(page)
    await page.getByRole('button', { name: view }).click()
    await expect(page.getByRole('heading', { name: 'Fleet overview' })).toBeVisible()

    const overflow = await page.evaluate(() => {
      const main = document.querySelector('main#main-content')!
      return { page: document.documentElement.scrollWidth - window.innerWidth, main: main.scrollWidth - main.clientWidth }
    })
    expect(overflow.page).toBeLessThanOrEqual(0)
    expect(overflow.main).toBeLessThanOrEqual(0)
  })
}

test('the sidebar is a 64px icon rail but every nav item keeps its accessible name', async ({ page }) => {
  await signIn(page)
  const sidebar = page.getByRole('complementary', { name: 'Primary navigation' })
  expect((await sidebar.boundingBox())!.width).toBeLessThanOrEqual(66)
  for (const name of ['Dashboards', 'Orbit', 'Ledger', 'Topology', 'Board', 'Log out']) {
    await expect(sidebar.getByRole(name === 'Dashboards' ? 'link' : 'button', { name, exact: true })).toBeVisible()
  }
})

test('Orbit stacks its text above the dial instead of overlapping it', async ({ page }) => {
  await signIn(page)
  await page.getByRole('button', { name: 'Orbit' }).click()
  const headline = page.getByRole('region', { name: 'Fleet overview' }).getByRole('heading', { level: 2 })
  const dial = page.getByRole('img', { name: /percent of devices reporting/ })
  await expect(dial).toBeVisible(DATA_READY)
  const h = (await headline.boundingBox())!
  const d = (await dial.boundingBox())!
  expect(d.y).toBeGreaterThanOrEqual(h.y + h.height)
})
