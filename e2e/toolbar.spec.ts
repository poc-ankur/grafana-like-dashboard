/**
 * What only a real browser can show about the toolbar, its menus and the chart
 * motion: layout, a styled list that is really open, and CSS that really runs.
 */

import { expect, test } from '@playwright/test'
import { signIn } from './fixtures'

for (const width of [1280, 1440]) {
  test(`the toolbar is one row at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 800 })
    await signIn(page)
    const middle = async (locator: import('@playwright/test').Locator) => {
      const box = (await locator.boundingBox())!
      return box.y + box.height / 2
    }
    const first = await middle(page.getByRole('combobox', { name: 'Fleet' }))
    for (const control of [page.getByRole('group', { name: 'Time range' }), page.getByRole('button', { name: 'New panel' })]) {
      expect(Math.abs((await middle(control)) - first)).toBeLessThan(6)
    }
  })
}

test.describe('on a phone', () => {
  test.use({ viewport: { width: 375, height: 812 }, hasTouch: true, isMobile: true })

  test('the filters fold away, Help opens them, and nothing scrolls sideways', async ({ page }) => {
    await signIn(page)
    const range = page.getByRole('group', { name: 'Time range' })
    await expect(range).toBeHidden()
    expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(0)

    await page.getByRole('button', { name: 'Menu' }).click()
    await page.getByRole('button', { name: 'Help', exact: true }).click()
    const help = page.getByRole('complementary', { name: 'Help' })
    await help.getByRole('searchbox').fill('time range')
    await help.getByRole('button', { name: /^Show me: .*time range/i }).click()
    await expect(range).toBeVisible()
  })
})

test('Escape in an open editor list closes the list, not the editor', async ({ page }) => {
  await signIn(page)
  await page.getByRole('button', { name: /^More options for/ }).first().click()
  await page.getByRole('menuitem', { name: 'Edit' }).click()
  const editor = page.getByRole('dialog', { name: /^Edit / })
  const field = editor.getByLabel('Field', { exact: true })

  await field.click()
  await expect.poll(() => field.evaluate((el) => el.matches(':open'))).toBe(true)
  await page.keyboard.press('Escape')
  await expect.poll(() => field.evaluate((el) => el.matches(':open'))).toBe(false)
  await expect(editor).toBeVisible()
})

const chartAnimations = () =>
  document.getAnimations().filter((a) => (a as CSSAnimation).animationName?.startsWith('chart')).length

test('charts draw themselves in once, and not again on a live refresh', async ({ page }) => {
  // Recorded as they start: a short animation can begin and end between two polls.
  await page.addInitScript(() => {
    const seen = window as unknown as { replays: number }
    seen.replays = 0
    document.addEventListener('animationstart', (e) => {
      if (e.animationName.startsWith('chart')) seen.replays += 1
    }, true)
  })
  const starts = () => page.evaluate(() => (window as unknown as { replays: number }).replays)
  await signIn(page)
  await page.getByRole('button', { name: 'Board' }).click()
  await expect.poll(starts).toBeGreaterThan(0)
  await expect.poll(() => page.evaluate(chartAnimations), { timeout: 15_000 }).toBe(0)

  await page.evaluate(() => {
    ;(window as unknown as { replays: number }).replays = 0
  })
  // Coming back to the tab refreshes at once, without waiting out the timer.
  const refreshed = page.waitForResponse((r) => r.url().includes('/api/query'))
  await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')))
  await refreshed
  await page.waitForTimeout(1_000)
  expect(await starts()).toBe(0)
})

test.describe('with reduced motion', () => {
  test.use({ reducedMotion: 'reduce' })

  test('no chart animates', async ({ page }) => {
    await signIn(page)
    await page.getByRole('button', { name: 'Board' }).click()
    await expect(page.getByRole('button', { name: /^More options for/ }).first()).toBeVisible()
    expect(await page.evaluate(chartAnimations)).toBe(0)
  })
})
