/**
 * The stale badge on a narrow stat tile. It says a reading is old, so it has to
 * be readable, but it used to lie over the title and the two buttons.
 */

import { expect, test } from '@playwright/test'
import { DATA_READY, panel, signIn } from './fixtures'

for (const width of [1440, 1280, 768]) {
  test(`at ${width}px the stale badge covers neither the title nor the buttons, and stays in its tile`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 })
    await signIn(page)
    const device = page.getByRole('combobox', { name: 'Device', exact: true })
    await device.click()
    await device.fill('stale')
    await page.getByRole('option', { name: /stale/ }).first().click()

    for (const title of ['Average charge', 'Pack voltage', 'Peak cell temperature', 'Average speed', 'Motor temperature', 'Controller temperature']) {
      const tile = panel(page, title)
      const badge = tile.locator('header').getByText(/^stale ·/).locator('..')
      await expect(badge).toBeVisible(DATA_READY)

      const b = (await badge.boundingBox())!
      const card = (await tile.boundingBox())!
      expect(b.x, `${title}: left edge`).toBeGreaterThanOrEqual(card.x)
      expect(b.x + b.width, `${title}: right edge`).toBeLessThanOrEqual(card.x + card.width)

      const others = {
        title: tile.getByRole('heading', { name: title }),
        expand: tile.getByRole('button', { name: `Expand ${title}`, exact: true }),
        menu: tile.getByRole('button', { name: `More options for ${title}`, exact: true }),
        value: tile.locator('.stat-value'),
      }
      for (const [name, other] of Object.entries(others)) {
        const o = (await other.boundingBox())!
        const apart = b.x >= o.x + o.width || o.x >= b.x + b.width || b.y >= o.y + o.height || o.y >= b.y + b.height
        expect(apart, `${title}: the badge covers the ${name}`).toBe(true)
      }

      // The line the badge takes must not push the figure out of the tile.
      const value = (await others.value.boundingBox())!
      const foot = (await tile.locator('footer').boundingBox())!
      expect(value.y + value.height, `${title}: the figure is cut off`).toBeLessThanOrEqual(foot.y + 1)
    }
  })
}
