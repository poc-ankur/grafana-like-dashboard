/**
 * E2E configuration.
 *
 * Playwright owns the dev server: `webServer` starts it and waits for the port,
 * so `npm run test:e2e` works from a cold checkout and nobody has to remember
 * to start Vite first. `reuseExistingServer` keeps a developer's running dev
 * server if there is one.
 *
 * Chromium only, on purpose. These tests exist to prove the journeys work, not
 * to sweep browser engines — cross-browser rendering is not the risk this
 * product has. Add a project here if that ever changes.
 */

import { defineConfig, devices } from '@playwright/test'

// Its own port, so a developer's running server (and their real database) is
// never the one under test.
const PORT = 5174
const BASE_URL = `http://localhost:${PORT}`

export default defineConfig({
  testDir: './e2e',
  fullyParallel: true,
  forbidOnly: Boolean(process.env.CI),

  // Assertions wait up to 10s, not Playwright's default 5s. These tests run
  // against the Vite dev server, where the first queries of a page wait on a
  // cold server and on-demand module transforms; with several workers (or a
  // busy machine, or a slow CI runner) that alone can pass 5s, and the Orbit and
  // Ledger checks failed on exactly that while passing alone. A real failure
  // still fails, only a little later.
  expect: { timeout: 10_000 },
  // A whole journey gets 60s, not the default 30s: one wait for data may take 25s
  // (DATA_READY), and a retry records a trace, which can double the time. At 30s
  // the longest journeys ran out on a busy machine, and so did their retries.
  timeout: 60_000,
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? [['github'], ['list']] : [['list']],

  use: {
    baseURL: BASE_URL,
    trace: 'on-first-retry',
    screenshot: 'only-on-failure',
  },

  projects: [{ name: 'chromium', use: { ...devices['Desktop Chrome'] } }],

  webServer: {
    command: `npm run dev -- --port ${PORT} --strictPort --bypass-lock`,
    env: { BYTEPRISM_LOCAL_DB: 'memory' },
    url: BASE_URL,
    reuseExistingServer: !process.env.CI,
    timeout: 120_000,
    stdout: 'ignore',
    stderr: 'pipe',
  },
})
