/** The styled list is an enhancement: touch and older browsers keep their own picker. */

import { readFileSync } from 'node:fs'
import { expect, it } from 'vitest'

const css = readFileSync(new URL('./menus.css', import.meta.url), 'utf8')

it('restyles a native select only where the browser can and the pointer is fine', () => {
  const guard = css.indexOf('@supports (appearance: base-select)')
  expect(guard).toBeGreaterThan(-1)
  expect(css.indexOf('@media (pointer: fine)')).toBeGreaterThan(guard)
  expect(css.slice(0, guard)).not.toContain('appearance: base-select;')
})

it('takes its colours from the tokens', () => {
  expect(css).not.toMatch(/#[0-9a-f]{3,8}\b|rgba?\(/i)
})
