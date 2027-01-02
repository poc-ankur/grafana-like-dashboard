import { describe, expect, it } from 'vitest'
import { labelAnchor, labelSize } from './radarLabels'

/** What a label of this size comes out as on screen. */
const px = (side: number) => (labelSize(side, side) * side) / 100

describe('labelSize', () => {
  it('is 12px on screen in a mid-size panel, whichever side is shorter', () => {
    expect(px(240)).toBeCloseTo(12)
    expect(labelSize(600, 240)).toBe(labelSize(240, 600))
  })

  // Regression: a fixed 3.4 units came out at 4px here.
  it('grows as far as the shape allows in the smallest panel', () => {
    expect(labelSize(300, 120)).toBe(7)
    expect(px(120)).toBeGreaterThan(8)
  })

  it('never falls under the original size, and uses it until measured', () => {
    expect(labelSize(900, 900)).toBe(3.4)
    expect(labelSize(0, 0)).toBe(3.4)
  })
})

describe('labelAnchor', () => {
  it('reads outward on each side when there is room', () => {
    expect(labelAnchor(95, 'Torque', 500, 150)).toBe('start')
    expect(labelAnchor(5, 'Torque', 500, 150)).toBe('end')
  })

  it('stays centred where reading outward would leave the panel', () => {
    expect(labelAnchor(95, 'Motor temperature', 150, 150)).toBe('middle')
  })

  it('centres the labels above and below, and everything until measured', () => {
    expect(labelAnchor(50, 'Torque', 500, 150)).toBe('middle')
    expect(labelAnchor(95, 'Torque', 0, 0)).toBe('middle')
  })
})
