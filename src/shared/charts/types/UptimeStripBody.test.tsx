/** UptimeStripBody — marks exactly the time slices that actually had a
 *  reading, never all 24 regardless of gaps. */

import { render, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { UptimeStripBody } from './UptimeStripBody'

const HOUR = 3_600_000
const START = 1_700_000_000_000

describe('UptimeStripBody', () => {
  it('marks every slice reporting when points span the whole window evenly', () => {
    const series = [
      {
        key: 'fleet',
        label: 'Fleet',
        points: Array.from({ length: 24 }, (_, i) => [START + i * HOUR, 50] as const),
        lastAt: START,
        stale: false,
        deviceCount: 1,
        staleCount: 0,
      },
    ]
    render(<UptimeStripBody series={series} />)
    expect(screen.getByText('24/24 reporting')).toBeVisible()
  })

  it('leaves a gap for a period with no readings at all', () => {
    // Only the first and last quarter of the window have data — the middle
    // half is silence, which must show up as unreported, not interpolated.
    const series = [
      {
        key: 'fleet',
        label: 'Fleet',
        points: [
          [START, 50],
          [START + 23 * HOUR, 50],
        ] as [number, number][],
        lastAt: START + 23 * HOUR,
        stale: false,
        deviceCount: 1,
        staleCount: 0,
      },
    ]
    render(<UptimeStripBody series={series} />)
    const image = screen.getByRole('img')
    expect(image.children).toHaveLength(24)
    const reported = [...image.children].filter((c) => (c as HTMLElement).title === 'Reported')
    // Exactly the two occupied cells, not the 22 empty ones in between.
    expect(reported).toHaveLength(2)
  })

  it('renders nothing for a series with no points', () => {
    const series = [{ key: 'fleet', label: 'Fleet', points: [], lastAt: 0, stale: false, deviceCount: 0, staleCount: 0 }]
    const { container } = render(<UptimeStripBody series={series} />)
    expect(container).toBeEmptyDOMElement()
  })
})
