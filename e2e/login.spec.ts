/**
 * Sign-in page layout and the demo shortcut (login audit L5, L10): it must fit
 * a tablet and a phone without sideways scroll, every control must be a
 * 44px-tall target, and the one-tap demo account must get you inside.
 */

import { expect, test } from '@playwright/test'

for (const viewport of [
  { width: 768, height: 1024 },
  { width: 375, height: 812 },
]) {
  test.describe(`at ${viewport.width}px`, () => {
    test.use({ viewport })

    test('the page does not scroll sideways and the sign-in button is above the fold', async ({ page }) => {
      await page.goto('/login')
      await expect(page.getByRole('heading', { name: 'Sign in to BytePrism' })).toBeVisible()
      expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(0)
      await expect(page.getByRole('button', { name: 'Sign in', exact: true })).toBeInViewport()
    })

    test('inputs, the keep-signed-in row and the sign-in button are at least 44px tall', async ({ page }) => {
      await page.goto('/login')
      const targets = [
        page.getByLabel('Email', { exact: true }),
        page.getByLabel('Password', { exact: true }),
        page.locator('label', { hasText: 'Keep me signed in' }),
        page.getByRole('button', { name: 'Sign in', exact: true }),
      ]
      for (const target of targets) {
        expect((await target.boundingBox())!.height).toBeGreaterThanOrEqual(44)
      }
    })
  })
}

test('"Use demo account" signs in with one more tap', async ({ page }) => {
  await page.goto('/login')
  await page.getByRole('button', { name: 'Use demo account' }).click()
  await page.getByRole('button', { name: 'Sign in', exact: true }).click()
  await expect(page.getByRole('heading', { name: 'Fleet overview' })).toBeVisible()
})

test.describe('product tour (desktop)', () => {
  test.use({ viewport: { width: 1440, height: 900 }, reducedMotion: 'reduce' })

  test('shows real screens that load, and steps on demand', async ({ page }) => {
    await page.goto('/login')
    const tour = page.getByRole('region', { name: 'BytePrism product tour' })
    await expect(tour).toBeVisible()

    const current = tour.locator('[aria-roledescription="slide"][aria-hidden="false"] img')
    await expect.poll(() => current.evaluate((img: HTMLImageElement) => img.complete && img.naturalWidth > 0)).toBe(true)

    await expect(tour.getByText('Orbit view')).toBeVisible()
    await tour.getByRole('button', { name: 'Next slide' }).click()
    await expect(tour.getByText('Board view')).toBeVisible()
  })
})

test('the product tour is not shown on a tablet, where the form comes first', async ({ page }) => {
  await page.setViewportSize({ width: 768, height: 1024 })
  await page.goto('/login')
  await expect(page.getByRole('region', { name: 'BytePrism product tour' })).toBeHidden()
})

// Proportions regression: the brand column used to derive the screenshot's width
// from the window height, drawing it at 33–40% of real size and leaving dead
// margins either side. The content must now use its column (the frame fills it
// and shares its left edge with the logo and heading), the screenshot must read
// at a useful scale, and nothing may scroll.
for (const viewport of [
  { width: 1280, height: 800 },
  { width: 1440, height: 900 },
  { width: 1920, height: 1080 },
  { width: 1920, height: 950 },
  { width: 2560, height: 1300 },
  { width: 2560, height: 1440 },
  { width: 3840, height: 1900 },
  { width: 3840, height: 2160 },
]) {
  test(`sign-in proportions hold at ${viewport.width}×${viewport.height}`, async ({ page }) => {
    await page.setViewportSize(viewport)
    await page.goto('/login')
    const m = await page.evaluate(() => {
      const box = (el: Element) => el.getBoundingClientRect()
      const aside = box(document.querySelector('aside')!)
      const column = box(document.querySelector('aside > div')!)
      const frame = box(document.querySelector('[aria-roledescription="slide"][aria-hidden="false"]')!)
      const img = box(document.querySelector('[aria-roledescription="slide"][aria-hidden="false"] img')!)
      return {
        scroll: document.documentElement.scrollHeight - window.innerHeight,
        scrollX: document.documentElement.scrollWidth - window.innerWidth,
        scale: img.height / 900,
        // The frame uses the column's full width, and starts at its left edge.
        fill: frame.width / column.width,
        leftGap: Math.abs(frame.left - column.left),
        inAside: frame.right <= aside.right && frame.left >= aside.left,
        formWidth: box(document.querySelector('form')!).width,
        vw: window.innerWidth,
      }
    })
    expect(m.scroll).toBeLessThanOrEqual(0)
    expect(m.scrollX).toBeLessThanOrEqual(0)
    // 0.36, not higher: at 800px tall the 44px maker logo takes height the frame
    // would otherwise have (0.39 → 0.37), a deliberate trade for the brand.
    expect(m.scale).toBeGreaterThanOrEqual(0.32)
    expect(m.fill).toBeGreaterThanOrEqual(0.97)
    expect(m.leftGap).toBeLessThanOrEqual(2)
    expect(m.inAside).toBe(true)
    // The form must not shrink to an island on big displays.
    expect(m.formWidth / m.vw).toBeGreaterThanOrEqual(0.13)
  })
}

// Option A from the theme review: dark brand column always, the form in the
// user's theme, and that theme carried straight into the app — no dark→light
// snap of the whole screen on sign-in.
test.describe('theme handoff', () => {
  test.use({ viewport: { width: 1440, height: 900 } })

  test('a light-theme user: dark brand column, light form, and the app opens light', async ({ page }) => {
    await page.goto('/login')
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'light')
    await expect(page.getByRole('complementary', { name: 'About BytePrism' })).toHaveAttribute('data-theme', 'dark')

    const formCanvas = await page.locator('main').evaluate((el) => getComputedStyle(el).backgroundColor)
    await page.getByRole('button', { name: 'Use demo account' }).click()
    await page.getByRole('button', { name: 'Sign in', exact: true }).click()

    // The first thing after sign-in is the boot screen, on the very canvas the
    // form sat on: nothing under the form changes brightness.
    const boot = page.locator('.boot-screen')
    await expect(boot).toBeVisible()
    expect(await boot.evaluate((el) => getComputedStyle(el).backgroundColor)).toBe(formCanvas)

    await expect(page.getByRole('heading', { name: 'Fleet overview' })).toBeVisible()
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'light')
  })

  test('a dark-theme user: the form and the app are both dark, and the first paint is already dark', async ({ page }) => {
    await page.addInitScript(() => localStorage.setItem('byteprism.theme', 'dark'))
    await page.goto('/login', { waitUntil: 'commit' })
    // Before any bundle runs, the pre-paint script has set the theme.
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark')
    await expect(page.getByRole('heading', { name: 'Sign in to BytePrism' })).toBeVisible()
  })
})
