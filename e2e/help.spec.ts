/**
 * Learning the app without outside help: the first visit, Help and its
 * "Show me", the reasons given in place, and taking back a mistake.
 *
 * "Show me" is checked for every control Help names, so renaming or removing
 * one fails here and not in front of a user.
 */

import { expect, test } from '@playwright/test'
import { HELP_TOPICS } from '../src/features/help/domain/topics'
import { HELP_TARGETS } from '../src/shared/help/targets'
import { DATA_READY, panel, signIn, waitForApp } from './fixtures'

const help = (page: import('@playwright/test').Page) => page.getByRole('complementary', { name: 'Help' })
const topicFor = (target: string) => HELP_TOPICS.find((t) => t.target === target)!

test('the first visit shows three cards once: a reload does not bring them back', async ({ page }) => {
  await signIn(page, '/dashboards', { firstVisit: true })
  const welcome = page.getByRole('region', { name: 'Welcome to BytePrism' })
  await expect(welcome).toBeVisible()
  await expect(welcome.getByRole('listitem')).toHaveCount(3)

  await page.reload()
  await waitForApp(page)
  await expect(welcome).toBeHidden()
})

test('every "Show me" finds its control', async ({ page }) => {
  // Freight has more than one region, and removing a panel fills the hidden list,
  // so nothing Help can point at is missing.
  await signIn(page)
  await page.getByLabel('Dashboard', { exact: true }).selectOption({ label: 'National Freight' })
  await expect(page.getByLabel('Region', { exact: true })).toBeVisible()
  await page.getByRole('button', { name: /^More options for/ }).first().click()
  await page.getByRole('menuitem', { name: /from this view$/ }).click()
  await expect(page.getByRole('button', { name: /not reporting. Why\?$/ }).first()).toBeVisible(DATA_READY)
  await page.getByRole('button', { name: 'Help', exact: true }).click()

  for (const target of HELP_TARGETS) {
    const { title } = topicFor(target)
    await help(page).getByRole('searchbox').fill(title)
    await help(page).getByRole('button', { name: `Show me: ${title}`, exact: true }).click()
    await expect(page.locator(`[data-help="${target}"][data-arrived]`), target).toHaveCount(1)
    await expect(help(page)).toBeVisible()
  }
})

test('Help says why a control is not there', async ({ page }) => {
  await signIn(page)
  await page.keyboard.press('?')
  await expect(help(page).getByRole('heading', { name: 'Keyboard shortcuts' })).toBeInViewport()
  const topic = topicFor('region')
  await help(page).getByRole('searchbox').fill(topic.title)
  await help(page).getByRole('button', { name: `Show me: ${topic.title}` }).click()
  await expect(help(page).getByRole('alert')).toContainText(topic.absent!)
})

test('Help sits beside the dashboard, covering none of it', async ({ page }) => {
  await signIn(page)
  await page.getByRole('button', { name: 'Help', exact: true }).click()
  const side = (await help(page).boundingBox())!
  const main = (await page.locator('main#main-content').boundingBox())!
  expect(main.x).toBeGreaterThanOrEqual(side.x + side.width - 1)
  expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(0)
})

for (const view of ['Board', 'Orbit']) {
  test(`a panel deleted from its menu in ${view} can be put back where it was`, async ({ page }) => {
    await signIn(page)
    await page.getByRole('button', { name: view, exact: true }).click()
    const target = panel(page, 'Average charge')
    const name = await target.getAttribute('aria-label')

    await page.getByRole('button', { name: 'More options for Average charge' }).click()
    await page.getByRole('menuitem', { name: 'Delete Average charge' }).click()
    await expect(target).toHaveCount(0)

    await page.getByRole('button', { name: 'Undo', exact: true }).click()
    await expect(target).toHaveAttribute('aria-label', name!)
  })
}

test("the first panel's menu opens inside the page, not under the sidebar", async ({ page }) => {
  await signIn(page)
  await page.getByRole('button', { name: 'More options for Average charge' }).click()
  const menu = (await page.getByRole('menu').boundingBox())!
  const main = (await page.locator('main#main-content').boundingBox())!
  expect(menu.x).toBeGreaterThanOrEqual(main.x)
})

test.describe('on a tablet', () => {
  test.use({ viewport: { width: 768, height: 1024 }, hasTouch: true })

  test('a tap on the silent count says what it means, inside the screen', async ({ page }) => {
    await signIn(page)
    const counts = page.getByRole('button', { name: /not reporting. Why\?$/ })
    await expect(counts.first()).toBeVisible(DATA_READY)
    // The narrow tiles at the right edge are the ones a note could run off.
    for (const i of [0, 1, 2, 3]) {
      await counts.nth(i).tap()
      const note = page.getByRole('note')
      await expect(note).toContainText('not drawn as zero')
      const box = (await note.boundingBox())!
      expect(box.x).toBeGreaterThanOrEqual(64)
      expect(box.x + box.width).toBeLessThanOrEqual(768)
      await page.keyboard.press('Escape')
      await expect(note).toBeHidden()
    }
  })

  test('Help steps aside to show the control it was covering', async ({ page }) => {
    await signIn(page)
    await page.getByRole('button', { name: 'Help', exact: true }).tap()
    const { title } = topicFor('project')
    await help(page).getByRole('searchbox').fill(title)
    await help(page).getByRole('button', { name: `Show me: ${title}` }).tap()
    await expect(help(page)).toBeHidden()
    await expect(page.locator('[data-help="project"][data-arrived]')).toBeVisible()
  })
})
