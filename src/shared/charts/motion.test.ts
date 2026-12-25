/** Chart motion: the ripple is capped, and nothing animates where it must not. */

import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { stagger } from './motion'

const css = readFileSync(new URL('./motion.css', import.meta.url), 'utf8')
const classes = (text: string) => [...new Set(text.match(/\.chart-[a-z-]+/g) ?? [])].sort()

describe('stagger', () => {
  it('numbers each mark, and stops adding delay after a dozen', () => {
    expect(stagger(0)).toEqual({ '--mark': 0 })
    expect(stagger(5)).toEqual({ '--mark': 5 })
    expect(stagger(400)).toEqual({ '--mark': 12 })
  })
})

describe('motion.css', () => {
  // The first rule with a duration lists every class that animates on arrival.
  const animated = classes(css.slice(css.indexOf('.chart-wipe-x,'), css.indexOf('animation-duration')))

  it('lists the arrival classes', () => {
    expect(animated.length).toBeGreaterThan(5)
  })

  it('pauses every one of them behind the boot screen', () => {
    const inert = css.slice(css.indexOf('.app-shell[inert]'), css.indexOf('animation-play-state'))
    expect(classes(inert)).toEqual(animated)
  })

  it('turns every one of them off for reduced motion, delays included', () => {
    const reduced = css.slice(css.indexOf('@media (prefers-reduced-motion'))
    expect(classes(reduced)).toEqual(animated)
    expect(reduced).toContain('animation: none')
  })

  it('never gives a keyframe an end state, so marks finish at their real size', () => {
    for (const [, body] of css.matchAll(/@keyframes [\w-]+ \{([\s\S]*?)\n\}/g)) {
      expect(body).not.toMatch(/\bto\s*\{(?![^}]*clip-path: inset\(0\))/)
    }
  })
})
