/** The assistant against the real dashboard: preview, refine, save, reload. */

import { expect, test, type Page } from '@playwright/test'
import { DATA_READY, panel, signIn, waitForApp } from './fixtures'

const panels = (page: Page) => page.getByRole('group', { name: /, row \d+, column \d+/ })
const chat = (page: Page) => page.getByRole('complementary', { name: 'Assistant' })

async function say(page: Page, text: string) {
  await chat(page).getByRole('textbox', { name: 'Message' }).fill(text)
  await page.keyboard.press('Enter')
}

async function ask(page: Page, text: string) {
  await page.getByLabel('Ask about your fleet or describe a panel').fill(text)
  await page.keyboard.press('Enter')
  // The chat's code arrives on first use, behind a whole board of queries.
  await expect(chat(page)).toBeVisible(DATA_READY)
}

test.describe('assistant', () => {
  test('a panel is previewed, refined, added only on request, and survives a reload with its conversation', async ({ page }) => {
    await signIn(page)
    const before = await panels(page).count()

    await ask(page, 'pack voltage for the last 6 hours')
    await expect(chat(page).getByRole('button', { name: /^Add to dashboard/ })).toBeVisible()
    await expect(chat(page).getByText('Answered by built-in matching')).toBeVisible()
    await say(page, 'by model')
    await expect(chat(page).getByText('Grouped by model', { exact: true })).toBeVisible()
    expect(await panels(page).count()).toBe(before)

    // By keyboard, like everything before it: the whole journey needs no mouse.
    await chat(page).getByRole('button', { name: /^Add to dashboard/ }).press('Enter')
    await expect(panels(page)).toHaveCount(before + 1)

    await page.reload()
    await waitForApp(page)
    await expect(panels(page)).toHaveCount(before + 1)
    await page.getByRole('button', { name: 'Assistant', exact: true }).click()
    await expect(chat(page).getByText(/^Added “/)).toBeVisible()
  })

  test('a panel is deleted only on the button, and Undo puts every panel back where it was in all four views', async ({ page }) => {
    await signIn(page)
    // Each panel's label carries its title, row, column and size.
    const views = ['Board', 'Ledger', 'Topology', 'Orbit']
    const positions = async () => {
      const all: string[][] = []
      for (const view of views) {
        await page.getByRole('button', { name: view, exact: true }).click()
        await expect(panels(page).first()).toBeVisible(DATA_READY)
        all.push(await panels(page).evaluateAll((els) => els.map((el) => el.getAttribute('aria-label') ?? '').sort()))
      }
      return all
    }
    const before = await positions()

    await ask(page, 'delete pack temperature by model')
    const confirm = chat(page).getByRole('button', { name: /^Delete panel/ })
    await expect(confirm).toBeVisible()
    await say(page, 'yes')
    await expect(chat(page).getByRole('log').getByText(/A message alone never deletes/)).toBeVisible()
    await confirm.click()
    await expect(chat(page).getByRole('log').getByText(/^Deleted “Pack temperature by model”/)).toBeVisible()
    expect(await positions()).not.toEqual(before)

    await say(page, 'undo')
    await expect(chat(page).getByRole('log').getByText(/^Undone\./)).toBeVisible()
    expect(await positions()).toEqual(before)
  })

  test('a message moves the dashboard, its project and its view, and Undo brings all of it back', async ({ page }) => {
    await signIn(page)
    await ask(page, 'open truck operations and ledger view')
    await expect(page.getByRole('heading', { name: 'Truck Operations', level: 1 })).toBeVisible()
    await expect(page.getByLabel('Project', { exact: true })).toHaveValue('haul-trk')
    await expect(page).toHaveURL(/fleet=haul-trk.*view=ledger|view=ledger.*fleet=haul-trk/)

    await chat(page).getByRole('button', { name: /^Undo/ }).click()
    await expect(page.getByRole('heading', { name: 'Fleet Overview', level: 1 })).toBeVisible()
    await expect(page.getByLabel('Project', { exact: true })).toHaveValue('zypp-del')
    await expect(page).toHaveURL(/view=board/)

    await say(page, 'show ZYPP-DEL-0042 for the last 24 hours')
    await expect(page).toHaveURL(/range=24h.*device=ZYPP-DEL-0042/)
  })

  test('the docked chat sits beside the panels, never over them', async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 800 })
    await signIn(page)
    await page.getByRole('button', { name: 'New panel' }).click()
    await expect(chat(page).getByRole('textbox', { name: 'Message' })).toBeFocused(DATA_READY)
    const edge = (await chat(page).boundingBox())?.x ?? 0
    await expect(async () => {
      for (const box of await panels(page).evaluateAll((all) => all.map((el) => el.getBoundingClientRect().right))) expect(box).toBeLessThanOrEqual(edge)
    }).toPass()
  })

  test('on a narrow window it covers the page, and steps aside once a panel is added', async ({ page }) => {
    await page.setViewportSize({ width: 900, height: 800 })
    await signIn(page)
    const before = await panels(page).count()
    await ask(page, 'pack voltage')
    await chat(page).getByRole('button', { name: /^Add to dashboard/ }).click()
    await expect(chat(page)).toBeHidden()
    await expect(panels(page)).toHaveCount(before + 1)
  })

  test('questions are answered, kept with their conversation, and give the same figures after a reload', async ({ page }) => {
    await signIn(page)
    const log = chat(page).getByRole('log')
    const before = await panels(page).count()
    await ask(page, 'which scooters have the hottest battery?')
    const devices = log.getByRole('list', { name: 'Highest 5 devices' })
    await expect(devices).toBeVisible(DATA_READY)
    await expect(log.getByText(/are not reporting and are left out/)).toBeVisible()
    const figures = await devices.innerText()

    await chat(page).getByRole('button', { name: 'New conversation' }).click()
    await say(page, 'is anything wrong with my fleet?')
    await expect(log.getByText(/degraded and/)).toBeVisible(DATA_READY)

    // The data moves on; what was answered then must not.
    await page.reload()
    await waitForApp(page)
    await page.getByRole('button', { name: 'Assistant', exact: true }).click()
    await chat(page).getByRole('button', { name: 'Expand assistant' }).click()
    await expect(panels(page)).toHaveCount(0)
    const history = chat(page).getByRole('navigation', { name: 'Conversations' })
    await history.getByRole('button', { name: 'which scooters have the hottest battery?', exact: true }).click()
    await expect(devices).toBeVisible(DATA_READY)
    expect(await devices.innerText()).toBe(figures)

    await chat(page).getByRole('button', { name: 'Expand assistant' }).click()
    await expect(panels(page)).toHaveCount(before)
  })

  test('Investigate explains a panel in the chat, from the expanded view too', async ({ page }) => {
    await signIn(page)
    const log = chat(page).getByRole('log')
    const tile = panel(page, 'Pack temperature by model')
    await tile.scrollIntoViewIfNeeded()
    await tile.getByRole('button', { name: 'Investigate Pack temperature by model' }).press('Enter', DATA_READY)
    await expect(log.getByText('Investigate “Pack temperature by model”')).toBeVisible(DATA_READY)
    await expect(log.getByText(/^Pack temperature by model/)).toBeVisible(DATA_READY)

    await tile.getByRole('button', { name: /expand/i }).click()
    const dialog = page.getByRole('dialog', { name: /Pack temperature by model/ })
    await dialog.getByRole('button', { name: /^Investigate/ }).click(DATA_READY)
    await expect(dialog).toBeHidden()
    await expect(log.getByText('Investigate “Pack temperature by model”')).toHaveCount(2)
  })

  test('with a model, the note shows first, the request holds no device, and a failure falls back', async ({ page }) => {
    await signIn(page)
    const log = chat(page).getByRole('log')
    const sent: string[] = []
    let up = true
    await page.route('**/api/assistant', async (route) => {
      if (route.request().method() === 'GET') return route.fulfill({ json: { configured: true } })
      sent.push(route.request().postData() ?? '')
      return up ? route.fulfill({ json: { intent: 'ask', ask: 'highest', stream: 'battery', field: 'cell_temp_max_c' } }) : route.fulfill({ status: 502, json: { error: 'x' } })
    })
    await page.getByLabel('Ask about your fleet or describe a panel').click()
    await expect(page.getByText(/Readings are not\./)).toBeVisible()
    await ask(page, 'who is worst off for warmth, apart from ZYPP-DEL-0042')
    await expect(log.getByText('Read by the AI model')).toBeVisible(DATA_READY)
    await expect(log.getByRole('list', { name: /^Highest/ })).toBeVisible(DATA_READY)
    expect(sent.join()).toContain('worst off for warmth')
    expect(sent.join()).not.toContain('0042')

    up = false
    await say(page, 'average speed')
    await expect(log.getByText("The AI model didn't respond, so this uses built-in matching.")).toBeVisible()
  })
})
