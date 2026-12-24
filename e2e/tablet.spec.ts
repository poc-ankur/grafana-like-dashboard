/**
 * Tablet layout — the primary persona is a service engineer on a tablet. At
 * 768px the sidebar must collapse to a rail and no view may scroll the page
 * sideways or lay text over its own hero (UI audit A1/A2).
 */

import { expect, test } from '@playwright/test'
import { DATA_READY, panel, signIn } from './fixtures'

test.use({ viewport: { width: 768, height: 1024 } })

for (const view of ['Orbit', 'Ledger', 'Topology', 'Board']) {
  test(`${view} does not scroll sideways at tablet width`, async ({ page }) => {
    await signIn(page)
    await page.getByRole('button', { name: view }).click()
    await expect(page.getByRole('heading', { name: 'Fleet Overview' })).toBeVisible()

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
  const headline = page.getByRole('region', { name: 'Fleet Overview' }).getByRole('heading', { level: 2 })
  const dial = page.getByRole('img', { name: /percent of devices reporting/ })
  await expect(dial).toBeVisible(DATA_READY)
  const h = (await headline.boundingBox())!
  const d = (await dial.boundingBox())!
  expect(d.y).toBeGreaterThanOrEqual(h.y + h.height)
})

// Regression: six tiles across 664px left ~60px inside each, so titles showed
// one letter and values lost their last digit.
test('Board stat tiles show their whole title and value', async ({ page }) => {
  await signIn(page)
  await expect(page.getByRole('button', { name: /not reporting. Why\?$/ }).first()).toBeVisible(DATA_READY)

  for (const title of ['Average charge', 'Pack voltage', 'Peak cell temperature', 'Average speed', 'Motor temperature', 'Controller temperature']) {
    const clipped = await panel(page, title).evaluate((frame) => {
      const card = frame.querySelector('section')!.getBoundingClientRect()
      // The "updating" dot comes and goes: measure with one there.
      const marks = frame.querySelector('header > div:last-child')!
      marks.insertAdjacentHTML('afterbegin', '<span class="panel-updating" style="width:6px;height:6px;flex:none"></span>')
      return [...frame.querySelectorAll<HTMLElement>('h2, .tabular-nums')]
        .filter((el) => {
          const box = el.getBoundingClientRect()
          return el.scrollWidth > el.clientWidth + 1 || (el.tagName === 'H2' && el.scrollHeight > el.clientHeight + 1) || box.right > card.right - 2 || box.width < 20
        })
        .map((el) => `${el.tagName} "${el.textContent}" ${el.clientWidth}/${el.scrollWidth}`)
    })
    expect(clipped, title).toEqual([])

    // Both buttons stay inside their own card.
    const card = (await panel(page, title).boundingBox())!
    for (const name of [`Expand ${title}`, `More options for ${title}`]) {
      const box = (await panel(page, title).getByRole('button', { name, exact: true }).boundingBox())!
      expect(box.x, name).toBeGreaterThanOrEqual(card.x)
      expect(box.x + box.width, name).toBeLessThanOrEqual(card.x + card.width)
    }
  }
})
