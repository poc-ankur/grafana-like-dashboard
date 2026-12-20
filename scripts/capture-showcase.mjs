/**
 * Captures the sign-in page's product showcase: each Dashboards view, in both
 * themes, from the running dev server. The screenshots are real product
 * screens over the deterministic demo data (the generator returns the same
 * numbers for the same window), so the marketing images never drift from what
 * the app actually draws. Re-run after a visual change:
 *
 *   npm run capture:showcase
 *
 * It starts its own Vite server on a spare port (or uses BASE_URL if given), so
 * it never depends on, or collides with, a dev server someone already has open.
 * Uses Playwright and Vite, both already dev dependencies.
 */

import { chromium } from '@playwright/test'
import { fileURLToPath } from 'node:url'
import { createServer } from 'vite'

let server = null
let BASE_URL = process.env.BASE_URL
if (!BASE_URL) {
  server = await createServer({ server: { port: 5199, strictPort: false }, logLevel: 'error' })
  await server.listen()
  BASE_URL = server.resolvedUrls.local[0].replace(/\/$/, '')
}
const OUT = fileURLToPath(new URL('../src/assets/showcase/', import.meta.url))
const VIEWS = ['orbit', 'ledger', 'topology', 'board']
const THEMES = ['light', 'dark']

const browser = await chromium.launch()
try {
  for (const theme of THEMES) {
    const context = await browser.newContext({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1, reducedMotion: 'reduce' })
    await context.addInitScript((t) => {
      localStorage.setItem('byteprism.user', 'operator@fleet.test')
      localStorage.setItem('byteprism.theme', t)
    }, theme)
    const page = await context.newPage()
    for (const view of VIEWS) {
      await page.goto(`${BASE_URL}/dashboards?fleet=zypp-del&range=6h&view=${view}`)
      await page.getByRole('heading', { name: 'Fleet overview' }).waitFor()
      await page.locator('.boot-screen').waitFor({ state: 'detached' }).catch(() => {})
      await page.getByText('Restoring your dashboard…').waitFor({ state: 'hidden' })
      // Let every panel's first query land and the chrome settle.
      await page.waitForFunction(() => document.querySelectorAll('[aria-busy="true"]').length === 0, null, { timeout: 15000 }).catch(() => {})
      await page.waitForTimeout(1500)
      await page.mouse.move(0, 899)
      const file = `${OUT}${view}-${theme}.jpg`
      await page.screenshot({ path: file, type: 'jpeg', quality: 82 })
      console.log('wrote', file)
    }
    await context.close()
  }
} finally {
  await browser.close()
  await server?.close()
}
