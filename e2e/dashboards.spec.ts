/**
 * Bytebeam-style seed dashboards, end to end: switching dashboard opens the
 * project it was built for, its panels read that project's streams, the
 * assumed truck tenant says so on screen, and the choice survives a reload.
 * This crosses the dashboard store, the scope store, the URL and the Worker,
 * which is why it is a journey rather than a unit test.
 */

import { expect, test } from '@playwright/test'
import { panel, signIn } from './fixtures'

test.describe('seed dashboards', () => {
  test('OTA Rollout opens on the scooter project with its cohort panels reading data', async ({ page }) => {
    await signIn(page)

    await page.getByLabel('Dashboard', { exact: true }).selectOption({ label: 'OTA Rollout' })

    await expect(page.getByRole('heading', { level: 1, name: 'OTA Rollout' })).toBeVisible()
    await expect(page.getByText(/Cohort B is failing and rolling back/)).toBeVisible()
    await expect(page.getByLabel('Project', { exact: true })).toHaveValue('zypp-del')
    const failed = panel(page, 'Cohort B · failed')
    await expect(failed).toBeVisible()
    await expect(failed.getByText('Failed (devices) · total · cohort B')).toBeVisible()
    // Reading data means a number on the tile — not an error, and not any of
    // the three empties, all of which would otherwise pass this test.
    await expect(failed.getByText(/^\d+\s*devices$/)).toBeVisible()
    for (const state of ['Query failed', 'No readings in this window', 'No devices match these filters', "This project doesn't send this stream"]) {
      await expect(failed.getByText(state)).toHaveCount(0)
    }
  })

  test('Truck Operations switches to the truck project and labels it an assumed tenant', async ({ page }) => {
    await signIn(page)

    await page.getByLabel('Dashboard', { exact: true }).selectOption({ label: 'Truck Operations' })

    await expect(page.getByLabel('Project', { exact: true })).toHaveValue('haul-trk')
    await expect(page).toHaveURL(/fleet=haul-trk/)
    await expect(page.getByText('Assumed tenant · not a Bytebeam customer')).toBeVisible()
    await expect(panel(page, 'Lowest tyre pressure')).toBeVisible()
    await expect(page.getByText("This project doesn't send this stream")).toHaveCount(0)

    // The open dashboard is remembered across a reload.
    await page.reload()
    await expect(page.getByRole('heading', { level: 1, name: 'Truck Operations' })).toBeVisible()

    // …and on a bare URL, with no ?fleet= to carry the project, it reopens on
    // its own project rather than the default scooter one.
    await page.goto('/dashboards')
    await expect(page.getByRole('heading', { level: 1, name: 'Truck Operations' })).toBeVisible()
    await expect(page.getByLabel('Project', { exact: true })).toHaveValue('haul-trk')
    await expect(page.getByText("This project doesn't send this stream")).toHaveCount(0)
  })

  test('a truck panel on a scooter project says the project does not send that stream', async ({ page }) => {
    await signIn(page)

    await page.getByLabel('Dashboard', { exact: true }).selectOption({ label: 'Truck Operations' })
    await page.getByLabel('Project', { exact: true }).selectOption('zypp-del')

    await expect(page.getByText("This project doesn't send this stream").first()).toBeVisible()
  })

  test('on a narrow stat tile the empty-state message fits, title first', async ({ page }) => {
    // Fleet Overview on the platform project: every scooter stat tile reads
    // "doesn't send this stream", in the grid's narrowest (~136px) column. The
    // explanation used to overflow the tile and, being centred, cut the top
    // of the title off as well.
    await signIn(page, '/dashboards?fleet=platform&range=6h&view=board')
    await expect(panel(page, 'Average charge').getByText("This project doesn't send this stream")).toBeVisible()

    const overflowing = await page.locator('section').evaluateAll((sections) =>
      sections
        .filter((s) => s.textContent?.includes("doesn't send this stream"))
        .filter((s) => {
          const body = s.querySelector('header + div')
          return body !== null && body.scrollHeight > body.clientHeight + 1
        })
        .map((s) => s.querySelector('h2')?.textContent),
    )
    expect(overflowing).toEqual([])
  })
})
