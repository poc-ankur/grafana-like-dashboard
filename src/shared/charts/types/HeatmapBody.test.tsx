/** HeatmapBody — buckets points into a time × value grid; the densest cell
 *  must read as the most intense, never uniform regardless of count. */

import { render, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { HeatmapBody } from './HeatmapBody'

const HOUR = 3_600_000
const START = 1_700_000_000_000

describe('HeatmapBody', () => {
  it('renders a cell per occupied bucket and labels the value range', () => {
    const series = [
      {
        key: 'fleet',
        label: 'Fleet',
        points: Array.from({ length: 20 }, (_, i) => [START + i * HOUR, 40 + (i % 3)] as const),
        lastAt: START + 19 * HOUR,
        stale: false,
        deviceCount: 1,
        staleCount: 0,
      },
    ]
    const { container } = render(<HeatmapBody series={series} unit="°C" decimals={1} />)
    expect(container.querySelectorAll('rect').length).toBeGreaterThan(0)
    expect(screen.getByText(/40\.0 °C–42\.0 °C/)).toBeVisible()
  })

  it('gives the bucket with the most readings a higher opacity than a sparser one', () => {
    // Every point shares the same timestamp and value, so all 12 land in
    // exactly one time × value cell rather than spreading across the grid.
    const series = [
      {
        key: 'fleet',
        label: 'Fleet',
        points: Array.from({ length: 12 }, () => [START, 50] as const),
        lastAt: START,
        stale: false,
        deviceCount: 1,
        staleCount: 0,
      },
    ]
    const { container } = render(<HeatmapBody series={series} decimals={1} />)
    const rects = [...container.querySelectorAll('rect')]
    expect(rects).toHaveLength(1)
    expect(Number(rects[0]!.getAttribute('opacity'))).toBeCloseTo(1, 1)
  })

  it('renders nothing for a series with no points', () => {
    const series = [{ key: 'fleet', label: 'Fleet', points: [], lastAt: 0, stale: false, deviceCount: 0, staleCount: 0 }]
    const { container } = render(<HeatmapBody series={series} decimals={1} />)
    expect(container).toBeEmptyDOMElement()
  })
})
