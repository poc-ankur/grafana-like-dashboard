/**
 * The Dashboards view switcher — four switchable layout styles reading the
 * same panels (docs/ui-revamp-plan.md). All three non-Board views now have
 * their own chrome (P6, P7, P8). What every journey here still has to prove
 * is the shared infrastructure: switching is reachable, it is reflected in
 * the URL and survives a reload, and — the one easy way to silently break —
 * switching never discards the fleet/range scope the user had set.
 */

import { expect, test } from '@playwright/test'
import { DATA_READY, signIn } from './fixtures'

test.describe('dashboard view switcher', () => {
  test('switching view updates the URL and survives a reload', async ({ page }) => {
    await signIn(page)

    await expect(page.getByRole('button', { name: 'Board' })).toHaveAttribute('aria-pressed', 'true')

    await page.getByRole('button', { name: 'Orbit' }).click()
    await expect(page.getByRole('button', { name: 'Orbit' })).toHaveAttribute('aria-pressed', 'true')
    await expect(page).toHaveURL(/view=orbit/)
    await expect(page.getByText('Root cause')).toBeVisible()

    await page.reload()
    await expect(page.getByText('Restoring your dashboard…')).toBeHidden()
    await expect(page.getByRole('button', { name: 'Orbit' })).toHaveAttribute('aria-pressed', 'true')
  })

  test('switching view does not discard the fleet or time range already chosen', async ({ page }) => {
    await signIn(page)

    await page.getByRole('button', { name: '24h' }).click()
    await expect(page).toHaveURL(/range=24h/)

    await page.getByRole('button', { name: 'Ledger' }).click()
    await expect(page).toHaveURL(/view=ledger/)
    // The view param was added, not swapped in for the scope that was there.
    await expect(page).toHaveURL(/range=24h/)
    await expect(page.getByRole('button', { name: '24h' })).toHaveAttribute('aria-pressed', 'true')
  })

  test('the same panels read in Board are visible in Orbit, Ledger and Topology too', async ({ page }) => {
    await signIn(page)

    for (const view of ['Orbit', 'Ledger', 'Topology', 'Board']) {
      await page.getByRole('button', { name: view, exact: true }).click()
      await expect(page.getByText('Devices by last reading').first()).toBeVisible()
    }
  })

  test("Orbit's chrome shows a headline, a reporting-health ring and the editable panels below it", async ({ page }) => {
    await signIn(page)

    await page.getByRole('button', { name: 'Orbit' }).click()
    // The ring is always present, independent of which panels exist — the
    // seed fleet always has some devices not reporting (ADR 0002 §4).
    await expect(page.getByRole('img', { name: /percent of devices reporting/ })).toBeVisible(DATA_READY)
    await expect(page.getByText('Root cause')).toBeVisible()
    // Still the same editable grid every other view reads.
    await expect(page.getByRole('button', { name: 'More options for Average charge' })).toBeVisible()
  })

  test("Ledger's chrome shows a headline, a hero chart and the editable panels below it", async ({ page }) => {
    await signIn(page)

    await page.getByRole('button', { name: 'Ledger' }).click()
    await expect(page.getByText(/Fleet held [\d.]+% reporting this window\./)).toBeVisible(DATA_READY)
    // Still the same editable grid every other view reads.
    await expect(page.getByRole('button', { name: 'More options for Devices by last reading' })).toBeVisible()
  })

  test("Topology's chrome shows the fleet graph, a details rail and the editable panels below it", async ({ page }) => {
    await signIn(page)

    await page.getByRole('button', { name: 'Topology' }).click()
    await expect(page.getByRole('heading', { name: 'Fleet topology' })).toBeVisible()
    // The fleet's own root node is selected by default.
    await expect(page.getByRole('button', { name: /Metro Delivery 2W/ })).toHaveAttribute('aria-pressed', 'true')
    // Clicking a model node moves the details rail and breadcrumb onto it.
    await page.getByRole('button', { name: /^EV-2W-/ }).first().click()
    await expect(page.getByText(/Metro Delivery 2W \/ Delhi NCR \/ EV-2W-/)).toBeVisible()
    // Still the same editable grid every other view reads.
    await expect(page.getByRole('button', { name: 'More options for Devices by last reading' })).toBeVisible()
  })

  test('editing a panel while in Orbit persists and is visible from Board too (P9)', async ({ page }) => {
    await signIn(page)

    await page.getByRole('button', { name: 'Orbit' }).click()
    await page.getByRole('button', { name: 'More options for Average charge' }).click()
    await page.getByRole('menuitem', { name: 'Edit Average charge' }).click()
    await page.getByLabel('Title').fill('Average charge (edited in Orbit)')
    await page.getByRole('button', { name: 'Done' }).click()
    await expect(page.getByRole('heading', { name: 'Average charge (edited in Orbit)' })).toBeVisible()

    await page.reload()
    await expect(page.getByText('Restoring your dashboard…')).toBeHidden()
    await expect(page.getByRole('heading', { name: 'Average charge (edited in Orbit)' })).toBeVisible()

    // The query/options a panel holds are shared across every view — only its
    // position within one view's grid is local to it (ADR 0002).
    await page.getByRole('button', { name: 'Board', exact: true }).click()
    await expect(page.getByRole('heading', { name: 'Average charge (edited in Orbit)' })).toBeVisible()
  })

  test('"remove from this view" and "delete" are distinct and both reversible (P9)', async ({ page }) => {
    await signIn(page)

    // Removing from Board does not touch the panel in Orbit.
    await page.getByRole('button', { name: 'More options for Average charge' }).click()
    await page.getByRole('menuitem', { name: 'Remove Average charge from this view' }).click()
    await expect(page.getByRole('heading', { name: 'Average charge' })).not.toBeVisible()
    await expect(page.getByText(/\d+ panels? hidden from this view/)).toBeVisible()

    await page.getByRole('button', { name: 'Orbit' }).click()
    await expect(page.getByRole('heading', { name: 'Average charge' })).toBeVisible()

    // Reversible: showing it again in Board brings back the same panel.
    await page.getByRole('button', { name: 'Board', exact: true }).click()
    await page.getByText(/\d+ panels? hidden from this view/).click()
    await page.getByRole('button', { name: 'Show Average charge here' }).click()
    await expect(page.getByRole('heading', { name: 'Average charge' })).toBeVisible()

    // Delete, by contrast, really does remove it everywhere.
    await page.getByRole('button', { name: 'More options for Average charge' }).click()
    await page.getByRole('menuitem', { name: 'Delete Average charge' }).click()
    await expect(page.getByRole('heading', { name: 'Average charge' })).not.toBeVisible()
    await page.getByRole('button', { name: 'Orbit' }).click()
    await expect(page.getByRole('heading', { name: 'Average charge' })).not.toBeVisible()
  })

  // Share is hidden for now (SHOW_SHARE in src/app/featureFlags.ts) — assert that,
  // and flip this back to toBeVisible() when the flag is turned on.
  // Regression: in Orbit, Ledger and Topology the WINDOW scrolled as well as the
  // app's own scroll area, so two scrollbars sat side by side. A 1px absolutely
  // positioned live region at the bottom of the content had no positioned
  // ancestor, so the scroll area could not clip it and it stretched the page.
  // The app scrolls in one place only: the window must never scroll.
  for (const view of ['Orbit', 'Ledger', 'Topology', 'Board']) {
    test(`${view}: only the app's own area scrolls, never the window as well`, async ({ page }) => {
      await signIn(page)
      await page.getByRole('button', { name: view }).click()
      await expect(page.getByRole('button', { name: view })).toHaveAttribute('aria-pressed', 'true')
      await page.waitForTimeout(1500)

      const m = await page.evaluate(() => {
        const de = document.documentElement
        const main = document.querySelector('.main-content')!
        return { windowOverflow: de.scrollHeight - de.clientHeight, mainScrolls: main.scrollHeight > main.clientHeight }
      })

      expect(m.mainScrolls).toBe(true) // the app's own area does the scrolling...
      expect(m.windowOverflow).toBeLessThanOrEqual(0) // ...and the window never does
    })
  }

  test('the page header hides Share for now and offers a New panel that opens the assistant ready to type', async ({ page }) => {
    await signIn(page)
    await expect(page.getByRole('button', { name: 'Share' })).toHaveCount(0)
    await page.getByRole('button', { name: 'New panel' }).click()
    await expect(page.getByRole('textbox', { name: 'Message' })).toBeFocused(DATA_READY)
  })

  test('every view places its own panels — Board carries the full chart gallery', async ({ page }) => {
    await signIn(page)
    // Board places 25 panels; Ledger places fewer, so the counts differ per view.
    const boardCount = await page.locator('[aria-label*=", row "]').count()
    await page.getByRole('button', { name: 'Ledger' }).click()
    await expect(page.getByText(/Fleet held [\d.]+% reporting this window\./)).toBeVisible()
    const ledgerCount = await page.locator('[aria-label*=", row "]').count()
    expect(boardCount).toBeGreaterThan(ledgerCount)
  })

  for (const view of ['Orbit', 'Ledger', 'Topology', 'Board']) {
    test(`${view}: a panel expands into a dialog, closes with Esc, and focus returns to its button`, async ({ page }) => {
      await signIn(page)
      await page.getByRole('button', { name: view, exact: true }).click()

      const expand = page.getByRole('button', { name: 'Expand Devices by last reading' })
      await expand.click()

      const dialog = page.getByRole('dialog', { name: 'Devices by last reading, expanded view' })
      await expect(dialog).toBeVisible()
      await expect(dialog.getByRole('complementary', { name: 'Panel details' })).toBeVisible()

      await page.keyboard.press('Escape')
      await expect(dialog).toBeHidden()
      await expect(expand).toBeFocused()

      // And the explicit Minimize button closes it too.
      await expand.click()
      await dialog.getByRole('button', { name: 'Close expanded view' }).click()
      await expect(dialog).toBeHidden()
    })
  }
})
