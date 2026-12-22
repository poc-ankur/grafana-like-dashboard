/// <reference types="node" />
/**
 * The app loads a trimmed icon stylesheet generated from the closed set in
 * Icon.tsx (scripts/build-icons.mjs), not Font Awesome's whole 126 kB one.
 * An icon added to Icon.tsx without regenerating would render as an empty box,
 * so this fails the moment the two drift.
 */

import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'

const read = (rel: string) => readFileSync(fileURLToPath(new URL(rel, import.meta.url)), 'utf8').replace(/\r\n/g, '\n')

const names = [...new Set([...read('./Icon.tsx').match(/const ICONS = \{([\s\S]*?)\} as const;/)![1]!.matchAll(/:\s*"([a-z0-9-]+)"/g)].map((m) => m[1]!))]
const generated = read('./icons.generated.css')

describe('generated icon stylesheet', () => {
  it('knows every icon the Icon component can draw', () => {
    expect(names.length).toBeGreaterThan(30)
    const missing = names.filter((n) => !new RegExp(`\\.fa-${n} \\{ --fa: "\\\\(?:[0-9a-f]+|.)"; \\}`).test(generated))
    expect(missing, 'run `npm run build:icons`').toEqual([])
  })

  it('carries no icon the app does not use', () => {
    const inCss = [...generated.matchAll(/^\.fa-([a-z0-9-]+) \{ --fa:/gm)].map((m) => m[1])
    expect(inCss.filter((n) => !names.includes(n!))).toEqual([])
  })

  it('declares the font it draws from, and the solid base rule', () => {
    expect(generated).toContain("font-family: 'Font Awesome 7 Free'")
    expect(generated).toContain('fa-solid-900.woff2')
    expect(generated).toMatch(/\.fa-solid::before \{\s*content: var\(--fa\)/)
  })

  it('replaced the full Font Awesome import in the global stylesheet', () => {
    const index = read('../../index.css')
    expect(index).toContain('icons.generated.css')
    expect(index).not.toContain('fontawesome-free/css')
  })
})
