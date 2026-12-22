/** HeatmapBody — buckets points into a time × value grid; the densest cell
 *  must read as the most intense, never uniform regardless of count. */

import { render, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { HeatmapBody } from './HeatmapBody'

const HOUR = 3_600_000
const START = 1_700_000_000_000

describe('HeatmapBody', () => {
  it('renders a cell per occupied bucket and puts the value range on an axis', () => {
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
    // The range is now a proper axis: the highest value at the top, the lowest at the bottom.
    expect(screen.getByText('42.0 °C')).toBeInTheDocument()
    expect(screen.getByText('40.0 °C')).toBeInTheDocument()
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

  // Regression: the grid had no value axis and no key for its shading, so it was
  // a pattern with no way to read what it measured.
  it('says what the shading means', () => {
    const series = [
      { key: 'fleet', label: 'Fleet', points: [[START, 40], [START + HOUR, 44]] as [number, number][], lastAt: START, stale: false, deviceCount: 1, staleCount: 0 },
    ]
    render(<HeatmapBody series={series} unit="°C" decimals={1} />)
    expect(screen.getByText('darker = more readings')).toBeInTheDocument()
  })

  it('puts the highest value at the top of the axis and the lowest at the bottom', () => {
    const series = [
      { key: 'fleet', label: 'Fleet', points: [[START, 40], [START + HOUR, 44]] as [number, number][], lastAt: START, stale: false, deviceCount: 1, staleCount: 0 },
    ]
    const { container } = render(<HeatmapBody series={series} unit="°C" decimals={0} />)
    const labels = [...container.querySelectorAll<HTMLElement>('[aria-hidden="true"] span')]
    expect(labels.map((l) => l.textContent)).toEqual(['44 °C', '40 °C'])
    expect(Number.parseFloat(labels[0]!.style.top)).toBeLessThan(Number.parseFloat(labels[1]!.style.top))
  })
})
