/// <reference types="node" />
/**
 * Deployment guard. BytePrism uses clean URLs (/login, /dashboards) through
 * BrowserRouter, so a refresh asks the host for a path that is not a file. On
 * Vercel that is a 404 unless every non-asset path is rewritten to index.html.
 * This pins the config that prevents it; the same refresh worked in the dev
 * server all along, which is why it only showed up once hosted.
 */

import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'

const root = (file: string) => fileURLToPath(new URL(`../../${file}`, import.meta.url))

describe('Vercel single-page-app routing', () => {
  const config = JSON.parse(readFileSync(root('vercel.json'), 'utf8')) as {
    rewrites: { source: string; destination: string }[]
  }
  const rule = config.rewrites[0]!
  // Vercel's source patterns are path-to-regexp; this one is a plain regex too.
  const matches = (path: string) => new RegExp(`^${rule.source}$`).test(path)

  it('sends app routes to index.html, so a refresh on them loads the app', () => {
    expect(rule.destination).toBe('/index.html')
    for (const path of ['/login', '/dashboards', '/dashboards/anything', '/a/b/c']) expect(matches(path)).toBe(true)
  })

  it('leaves the serverless API and built assets alone, so a missing asset is a real 404', () => {
    for (const path of ['/api/assistant', '/assets/index-abc123.js']) expect(matches(path)).toBe(false)
  })

  // With base './' a refresh on a nested path fetched its scripts from the wrong
  // folder, got index.html back, and showed a blank page.
  it('builds with absolute asset URLs, so a deep-path refresh still finds its scripts', () => {
    expect(readFileSync(root('vite.config.ts'), 'utf8')).toMatch(/base:\s*['"]\/['"]/)
  })
})

// A red gate nobody sees is no gate: nothing ran `verify` before, so failures
// (including a broken login layout) reached a demo unnoticed.
describe('CI', () => {
  const ci = readFileSync(root('.github/workflows/ci.yml'), 'utf8').replace(/\r\n/g, '\n')

  it('runs the full gate on every pull request and push to master', () => {
    expect(ci).toMatch(/on:\s*\n\s*pull_request:/)
    expect(ci).toMatch(/push:\s*\n\s*branches: \[master\]/)
    expect(ci).toContain('run: npm run verify')
  })

  it('installs the browser the end-to-end tests need', () => {
    expect(ci).toContain('npx playwright install')
  })

  it('uses a Node version the project supports (20.19+ or 22.12+)', () => {
    expect(ci).toMatch(/node-version: 22/)
  })
})
