/**
 * Every walkthrough, walked by doing what it says. A step that the app can no
 * longer show as done fails here and not in front of a user.
 */

import { expect, test, type Page } from '@playwright/test'
import { DATA_READY, signIn, waitForApp } from './fixtures'

const guide = (page: Page) => page.getByRole('region', { name: 'Guide' })
const at = (page: Page, title: string) => expect(guide(page).getByRole('heading', { name: title }), title).toBeVisible(DATA_READY)

async function start(page: Page, goal: string) {
  await page.getByRole('button', { name: 'Walk me through it' }).click()
  await guide(page).getByRole('button', { name: goal }).click()
  await expect(page.getByText('Practice copy: your dashboard is not changed')).toBeVisible()
}

for (const [screen, size] of [['a desktop', { width: 1280, height: 720 }], ['a tablet', { width: 768, height: 1024 }]] as const) test(`"Find a problem" on ${screen}: three lessons done by doing them`, async ({ page }) => {
  await page.setViewportSize(size)
  await signIn(page, '/dashboards', { firstVisit: true })
  await start(page, 'Find a problem')

  await at(page, 'Is anything wrong? · 1 of 3')
  await page.getByRole('button', { name: /not reporting. Why\?$/ }).first().click()
  await at(page, 'Is anything wrong? · 2 of 3')
  await page.keyboard.press('Escape')
  await page.getByRole('button', { name: /^Expand / }).first().click()
  await at(page, 'Is anything wrong? · 3 of 3')
  await page.keyboard.press('Escape')

  await at(page, 'Look closer · 1 of 3')
  await page.getByRole('button', { name: '24h', exact: true }).click()
  await at(page, 'Look closer · 2 of 3')
  await page.getByRole('combobox', { name: 'Device', exact: true }).click()
  await page.getByRole('option', { name: /^ZYPP-DEL-0003/ }).click()
  await at(page, 'Look closer · 3 of 3')
  await page.getByRole('button', { name: 'Back to fleet' }).click()

  await at(page, 'Investigate · 1 of 2')
  const investigate = page.getByRole('button', { name: /^Investigate / }).first()
  await investigate.focus()
  await investigate.press('Enter')
  await at(page, 'Investigate · 2 of 2')
  await guide(page).getByRole('button', { name: 'Next' }).click()
  await at(page, "That's it")
  await guide(page).getByRole('button', { name: 'Back to my dashboard' }).click()
  await expect(guide(page)).toBeHidden()
  await expect(page.getByRole('button', { name: '6h', exact: true })).toHaveAttribute('aria-pressed', 'true')
})

test('"Build a dashboard": asking, arranging and the views, with the real dashboard untouched', async ({ page }) => {
  await signIn(page, '/dashboards', { firstVisit: true })
  const panels = page.locator('[data-panel-id]')
  await expect(panels.first()).toBeVisible()
  const ids = () => panels.evaluateAll((all) => all.map((p) => p.getAttribute('data-panel-id')).sort())
  const mine = await ids()
  await start(page, 'Build a dashboard')

  await at(page, 'Ask for a panel · 1 of 2')
  const message = page.getByLabel('Message', { exact: true })
  await message.fill('Battery temperature by region')
  await message.press('Enter')
  await at(page, 'Ask for a panel · 2 of 2')
  await page.getByRole('button', { name: 'Add to dashboard' }).click()

  await at(page, 'Make it yours · 1 of 4')
  const first = page.locator('[data-panel-id]').first()
  await first.focus()
  await page.keyboard.press('Space')
  await page.keyboard.press('ArrowRight')
  await page.keyboard.press('ArrowDown')
  await page.keyboard.press('Space')
  await at(page, 'Make it yours · 2 of 4')
  await first.focus()
  await page.keyboard.press('Space')
  await page.keyboard.press('Shift+ArrowDown')
  await page.keyboard.press('Space')
  await at(page, 'Make it yours · 3 of 4')
  await page.getByRole('button', { name: /^More options for/ }).first().click()
  await page.getByRole('menuitem', { name: /delete/i }).click()
  await at(page, 'Make it yours · 4 of 4')
  await page.getByRole('button', { name: 'Undo', exact: true }).click()

  for (const [index, view] of ['Orbit', 'Ledger', 'Topology', 'Board'].entries()) {
    await at(page, `Four views · ${index + 1} of 4`)
    await page.getByRole('group', { name: 'Dashboard view' }).getByRole('button', { name: new RegExp(view) }).click()
  }
  await at(page, "That's it")
  await guide(page).getByRole('button', { name: 'Back to my dashboard' }).click()
  expect(await ids()).toEqual(mine)
})

test('a reload in the middle of practice opens your own dashboard, unchanged', async ({ page }) => {
  await signIn(page, '/dashboards', { firstVisit: true })
  await start(page, 'Just looking')
  const count = await page.locator('[data-panel-id]').count()
  await page.getByRole('button', { name: /^More options for/ }).first().click()
  await page.getByRole('menuitem', { name: /delete/i }).click()
  await expect(page.locator('[data-panel-id]')).toHaveCount(count - 1)

  await page.reload()
  await waitForApp(page)
  await expect(page.locator('[data-panel-id]')).toHaveCount(count)
  await expect(guide(page)).toBeHidden()
})

test('a question about the app is answered in the Assistant, and "What is this?" names a control', async ({ page }) => {
  await signIn(page)
  await page.getByRole('button', { name: 'Assistant', exact: true }).click()
  await page.getByRole('button', { name: 'What is this?' }).click()
  await page.getByRole('button', { name: '24h', exact: true }).click()
  await expect(guide(page).getByRole('heading')).toContainText(/range/i)
  await expect(page.getByRole('button', { name: '24h', exact: true })).toHaveAttribute('aria-pressed', 'false')
  await guide(page).getByRole('button', { name: 'End walkthrough' }).click()
  const message = page.getByLabel('Message', { exact: true })
  await message.fill('how do I resize a panel?')
  await message.press('Enter')
  await page.getByRole('log').getByRole('button', { name: 'Show me' }).click()
  await expect(page.locator('[data-help="resize-panel"][data-arrived]')).toHaveCount(1)
})
