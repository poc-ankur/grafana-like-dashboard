/** CalendarBody — counts only readings that actually crossed a threshold;
 *  falls back to presence when the field has no threshold defined. */

import { render, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { CalendarBody } from './CalendarBody'

const HOUR = 3_600_000
const START = 1_700_000_000_000

describe('CalendarBody', () => {
  it('counts only the breaching readings as breached periods', () => {
    const series = [
      {
        key: 'fleet',
        label: 'Fleet',
        points: [
          [START, 10],
          [START + HOUR, 10],
          [START + 40 * HOUR, 90],
        ] as [number, number][],
        lastAt: START,
        stale: false,
        deviceCount: 1,
        staleCount: 0,
      },
    ]
    render(<CalendarBody series={series} thresholds={[{ value: 50, level: 'warn' }]} />)
    expect(screen.getByRole('img', { name: /1 of 48 periods had a threshold breach/ })).toBeInTheDocument()
  })

  it('falls back to presence when no thresholds are defined for the field', () => {
    const series = [
      {
        key: 'fleet',
        label: 'Fleet',
        points: [[START, 10]] as [number, number][],
        lastAt: START,
        stale: false,
        deviceCount: 1,
        staleCount: 0,
      },
    ]
    render(<CalendarBody series={series} thresholds={[]} />)
    expect(screen.getByRole('img', { name: /1 of 48 periods reported/ })).toBeInTheDocument()
  })

  it('renders nothing for an empty series', () => {
    const series = [{ key: 'fleet', label: 'Fleet', points: [], lastAt: 0, stale: false, deviceCount: 0, staleCount: 0 }]
    const { container } = render(<CalendarBody series={series} thresholds={[]} />)
    expect(container).toBeEmptyDOMElement()
  })
})
