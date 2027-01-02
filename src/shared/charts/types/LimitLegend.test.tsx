/** LimitLegend — a limit that cannot be drawn must still be said. */

import { render, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { LimitLegend } from './LimitLegend'
import { limitsInRange } from './limits'
import type { Threshold } from '../../analytics/types'

const limits: Threshold[] = [{ value: 118, level: 'crit' }, { value: 105, level: 'warn' }]
const items = () => screen.getAllByRole('listitem').map((li) => li.textContent)

describe('LimitLegend', () => {
  it('names each limit, lowest first', () => {
    render(<LimitLegend thresholds={limits} unit="°C" decimals={1} />)
    expect(items()).toEqual(['warning at 105 °C', 'critical at 118 °C'])
  })

  it('says on which side a limit outside the scale lies', () => {
    render(<LimitLegend thresholds={limits} unit="°C" decimals={1} range={{ lo: 110, hi: 115 }} />)
    expect(items()).toEqual(['warning at 105 °C, below this range', 'critical at 118 °C, above this range'])
  })

  it('is absent without limits', () => {
    const { container } = render(<LimitLegend thresholds={[]} decimals={1} />)
    expect(container).toBeEmptyDOMElement()
  })
})

it('a limit exactly at an end of the scale is drawn', () => {
  expect(limitsInRange(limits, { lo: 105, hi: 118 })).toHaveLength(2)
  expect(limitsInRange(limits, { lo: 105.1, hi: 117.9 })).toHaveLength(0)
})
