/**
 * The seeded dashboard and what can be done to its panels, against the real
 * grid and IndexedDB. Asking for a panel is in assistant.spec.ts.
 */

import { expect, test } from '@playwright/test'
import { panel, signIn, waitForApp } from './fixtures'

test.describe('dashboard', () => {
  test('the seeded dashboard renders all twenty-eight Board panels, none of them broken', async ({ page }) => {
    await signIn(page)

    const panels = page.getByRole('group', { name: /, row \d+, column \d+/ })
    await expect(panels.first()).toBeVisible()
    // The exact count from Fleet Overview's seed — "more than zero" would still
    // pass with panels silently missing.
    await expect(panels).toHaveCount(28)
    await expect(page.locator('[data-panel-state="error"]')).toHaveCount(0)
  })

  test('a panel can be deleted and stays deleted', async ({ page }) => {
    await signIn(page)

    const panels = page.getByRole('group', { name: /, row \d+, column \d+/ })
    const before = await panels.count()

    const firstName = await panels.first().getAttribute('aria-label')
    const title = (firstName ?? '').split(',')[0]
    expect(title.length).toBeGreaterThan(0)

    await panel(page, title).hover()
    await page.getByRole('button', { name: `More options for ${title}` }).click()
    await page.getByRole('menuitem', { name: `Delete ${title}` }).click()

    await expect(async () => {
      expect(await panels.count()).toBe(before - 1)
    }).toPass()

    await page.reload()
    await waitForApp(page)
    await expect(panel(page, title)).toHaveCount(0)
  })
})
