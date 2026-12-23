/**
 * The journey the product is built around: ask for a panel, get a panel, and
 * still have it after a reload.
 *
 * This is the one place the whole stack is exercised together — the ask bar's
 * local grammar, PanelSpec validation, the grid, and IndexedDB persistence.
 * Each of those has unit tests; only E2E proves they are actually wired to
 * each other.
 */

import { expect, test } from '@playwright/test'
import { panel, signIn } from './fixtures'

test.describe('dashboard', () => {
  test('the seeded dashboard renders all twenty-eight Board panels, none of them broken', async ({ page }) => {
    await signIn(page)

    const panels = page.getByRole('group', { name: /, row \d+, column \d+/ })
    await expect(panels.first()).toBeVisible()
    // The exact count from Fleet Overview's seed — "more than zero" would still
    // pass with panels silently missing.
    await expect(panels).toHaveCount(28)
    await expect(page.getByText('Query failed')).toHaveCount(0)
  })

  test('a panel asked for in plain language is added and survives a reload', async ({ page }) => {
    await signIn(page)

    const before = await page.getByRole('group', { name: /, row \d+, column \d+/ }).count()

    await page.getByLabel('Describe a panel to add').fill('pack voltage for the last 6 hours')
    await page.getByRole('button', { name: 'Generate panel', exact: true }).click()

    const panels = page.getByRole('group', { name: /, row \d+, column \d+/ })
    await expect(async () => {
      expect(await panels.count()).toBe(before + 1)
    }).toPass()

    // Whatever keys this machine has, the test must not have used a real model:
    // it would make the result vary and spend a free quota on every run.
    await expect(page.getByText(/interpreted by (the built-in phrase matcher|a saved example answer)/)).toBeVisible()
    await expect(page.getByText('interpreted by the model')).toHaveCount(0)

    // Persistence is the claim worth proving: the layout is written to
    // IndexedDB, so the new panel must still be there after a full reload.
    await page.reload()
    await expect(page.getByText('Restoring your dashboard…')).toBeHidden()
    await expect(async () => {
      expect(await panels.count()).toBe(before + 1)
    }).toPass()
  })

  test('the add-panel button is unavailable until something is asked', async ({ page }) => {
    await signIn(page)

    const add = page.getByRole('button', { name: 'Generate panel', exact: true })
    await expect(add).toBeDisabled()

    await page.getByLabel('Describe a panel to add').fill('motor temperature')
    await expect(add).toBeEnabled()
  })

  test('a panel can be deleted and stays deleted', async ({ page }) => {
    await signIn(page)

    const panels = page.getByRole('group', { name: /, row \d+, column \d+/ })
    const before = await panels.count()

    const firstName = await panels.first().getAttribute('aria-label')
    const title = (firstName ?? '').split(',')[0]
    expect(title.length).toBeGreaterThan(0)

    await panel(page, title).hover()
    await page.getByRole('button', { name: `Delete ${title}` }).click()

    await expect(async () => {
      expect(await panels.count()).toBe(before - 1)
    }).toPass()

    await page.reload()
    await expect(page.getByText('Restoring your dashboard…')).toBeHidden()
    await expect(panel(page, title)).toHaveCount(0)
  })
})
