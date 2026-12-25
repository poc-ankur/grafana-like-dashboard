/**
 * Scope is URL-encoded so a dashboard can be shared as a link. That claim only
 * holds end to end — the store, the URL sync hook and the router all have to
 * agree — so it is tested here rather than in a unit test.
 */

import { expect, test } from '@playwright/test'
import { signIn } from './fixtures'

test.describe('scope', () => {
  test('the selected time range is reflected in the URL and restored from it', async ({ page }) => {
    await signIn(page)

    await page.getByRole('button', { name: '24h' }).click()
    await expect(page.getByRole('button', { name: '24h' })).toHaveAttribute('aria-pressed', 'true')
    await expect(page).toHaveURL(/range=24h/)

    // The link is the contract: opening the URL fresh must restore the range.
    await page.reload()
    await expect(page.getByRole('button', { name: '24h' })).toHaveAttribute('aria-pressed', 'true')
  })

  test('picking a device moves the dashboard into device scope, and it survives a reload', async ({ page }) => {
    await signIn(page)

    // A device far past the 40 the old dropdown stopped at, found by typing part of its ID.
    const target = 'ZYPP-DEL-0777'
    const device = page.getByRole('combobox', { name: 'Device', exact: true })
    await device.click()
    await device.fill('0777')
    await page.getByRole('option', { name: new RegExp(`^${target}`) }).click()

    await expect(page).toHaveURL(new RegExp(`device=${target}`))
    await expect(device).toHaveValue(new RegExp(`^${target}`))
    // Not just the control and the URL — the breadcrumb, and therefore the
    // panels behind it, must actually have switched.
    const path = page.getByRole('navigation', { name: 'Scope path' })
    await expect(path).toContainText(target)

    // The link is the contract: reopening it must restore the same device,
    // not fall back to "All devices" while the URL still names one.
    await page.reload()
    await expect(page.getByText('Restoring your dashboard…')).toBeHidden()
    await expect(device).toHaveValue(new RegExp(`^${target}`))
    await expect(path).toContainText(target)
  })

  test('the theme toggle switches themes and the choice persists', async ({ page }) => {
    await signIn(page)

    const html = page.locator('html')
    const initial = await html.getAttribute('data-theme')
    const target = initial === 'dark' ? 'light' : 'dark'

    await page.getByRole('button', { name: `Switch to ${target} theme` }).click()
    await expect(html).toHaveAttribute('data-theme', target)

    await page.reload()
    await expect(html).toHaveAttribute('data-theme', target)
  })
})
