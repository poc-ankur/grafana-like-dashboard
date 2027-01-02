/** HistogramBody — stale rows must be excluded from the distribution, not
 *  counted as if they were a live reading (CLAUDE.md §2.3). Had no coverage
 *  before the chart registry move. */

import { render, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { makeFreshness, makeSnapshotRow } from '../../../test/factories'
import { HistogramBody } from './HistogramBody'

describe('HistogramBody', () => {
  it('excludes stale rows from both the bins and the device count', () => {
    const rows = [
      makeSnapshotRow({ deviceId: 'LIVE-1', value: 50, stale: false }),
      makeSnapshotRow({ deviceId: 'LIVE-2', value: 60, stale: false }),
      makeSnapshotRow({ deviceId: 'DEAD-1', value: 999, stale: true }),
    ]
    render(<HistogramBody rows={rows} decimals={1} />)
    // Only the two live rows are counted — the stale one's 999 would have
    // blown the bin range wide open had it leaked in.
    expect(screen.getByText('2 live devices')).toBeVisible()
  })

  it('renders nothing when every row is stale, rather than a misleading empty-looking chart', () => {
    const rows = [makeSnapshotRow({ stale: true })]
    const { container } = render(<HistogramBody rows={rows} decimals={1} />)
    expect(container).toBeEmptyDOMElement()
  })

  // Regression: nothing said what the bar heights were, and "194 devices" read as
  // the fleet when it was the live part of a 200-device sample of 1,200.
  describe('reading the bars', () => {
    const rows = [
      ...Array.from({ length: 6 }, (_, i) => makeSnapshotRow({ deviceId: `a${i}`, value: 50, stale: false })),
      ...Array.from({ length: 2 }, (_, i) => makeSnapshotRow({ deviceId: `b${i}`, value: 90, stale: false })),
    ]

    it('labels the height of the tallest bar, and zero, as device counts', () => {
      render(<HistogramBody rows={rows} decimals={0} />)
      expect(screen.getByText('6')).toBeInTheDocument() // the busiest band
      expect(screen.getByText('0')).toBeInTheDocument()
    })

    it('says that the bars count devices', () => {
      render(<HistogramBody rows={rows} decimals={0} />)
      expect(screen.getByText('bars: devices per band')).toBeInTheDocument()
    })

    it('says it is a sample when the rows are only part of the fleet', () => {
      render(<HistogramBody rows={rows} decimals={0} freshness={makeFreshness({ totalCount: 1200 })} />)
      expect(screen.getByText('8 live, sample of 1,200')).toBeVisible()
    })

    it('does not call the whole fleet a sample', () => {
      render(<HistogramBody rows={rows} decimals={0} freshness={makeFreshness({ totalCount: 8 })} />)
      expect(screen.getByText('8 live devices')).toBeVisible()
    })
  })
})

describe('HistogramBody limits', () => {
  const at = (...values: number[]) => values.map((value, i) => makeSnapshotRow({ deviceId: `d${i}`, value, stale: false }))
  const limits = [{ value: 75, level: 'warn' as const }, { value: 120, level: 'crit' as const }]
  const lines = (c: HTMLElement) => [...c.querySelectorAll<HTMLElement>('[data-limit]')]

  it('draws a limit where its value falls, and says where one off the scale is', () => {
    const { container } = render(<HistogramBody rows={at(0, 50, 100)} unit="°C" decimals={0} thresholds={limits} />)
    expect(lines(container).map((l) => l.dataset.limit)).toEqual(['warn'])
    expect(parseFloat(lines(container)[0]!.style.left)).toBeCloseTo(75)
    const legend = screen.getByRole('list', { name: 'Legend' })
    expect(legend).toHaveTextContent('warning at 75 °C')
    expect(legend).toHaveTextContent('critical at 120 °C, above this range')
  })

  it('takes the scale from live devices only', () => {
    const rows = [...at(0, 50), makeSnapshotRow({ deviceId: 'dead', value: 200, stale: true })]
    const { container } = render(<HistogramBody rows={rows} decimals={0} thresholds={limits} />)
    expect(lines(container)).toHaveLength(0)
  })

  it('does not place a limit beside devices that all read the same', () => {
    const { container } = render(<HistogramBody rows={at(73, 73)} decimals={0} thresholds={limits} />)
    expect(lines(container)).toHaveLength(0)
    expect(screen.getByText(/warning at 75, above this range/)).toBeVisible()
  })

  it('has no lines or legend without limits', () => {
    const { container } = render(<HistogramBody rows={at(0, 100)} decimals={0} thresholds={[]} />)
    expect(lines(container)).toHaveLength(0)
    expect(screen.queryByRole('list', { name: 'Legend' })).not.toBeInTheDocument()
  })
})
