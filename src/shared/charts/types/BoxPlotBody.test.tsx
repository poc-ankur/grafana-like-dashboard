/** BoxPlotBody — quartiles per group, stale rows excluded from the
 *  distribution so one old reading can't stretch every group's scale. */

import { render, screen } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import { makeSnapshotRow } from '../../../test/factories'
import { BoxPlotBody } from './BoxPlotBody'

describe('BoxPlotBody', () => {
  it('renders one box per group, labelled by the group key', () => {
    const rows = [
      makeSnapshotRow({ deviceId: 'a', region: 'Delhi', value: 40, stale: false }),
      makeSnapshotRow({ deviceId: 'b', region: 'Delhi', value: 60, stale: false }),
      makeSnapshotRow({ deviceId: 'c', region: 'Pune', value: 20, stale: false }),
    ]
    render(<BoxPlotBody rows={rows} groupBy="region" decimals={1} />)
    expect(screen.getByRole('img', { name: /2 groups/ })).toBeInTheDocument()
    expect(screen.getByText('Delhi')).toBeVisible()
    expect(screen.getByText('Pune')).toBeVisible()
  })

  it('excludes a stale row from its group, not just from the count but from the scale', () => {
    const rows = [
      makeSnapshotRow({ deviceId: 'a', region: 'Delhi', value: 50, stale: false }),
      makeSnapshotRow({ deviceId: 'b', region: 'Delhi', value: 50, stale: false }),
      // An extreme stale value that would blow the whole chart's scale open
      // if it leaked into the distribution.
      makeSnapshotRow({ deviceId: 'c', region: 'Delhi', value: 99999, stale: true }),
    ]
    const { container } = render(<BoxPlotBody rows={rows} groupBy="region" decimals={1} />)
    // Both live rows have the same value — the box collapses to a thin line,
    // not something stretched by the excluded outlier's value of 99999.
    const rect = container.querySelector('rect')!
    expect(Number(rect.getAttribute('height'))).toBeLessThan(5)
  })

  it('renders nothing when every row is stale, for a grouping that excludes them', () => {
    const rows = [makeSnapshotRow({ stale: true })]
    const { container } = render(<BoxPlotBody rows={rows} groupBy="region" decimals={1} />)
    expect(container).toBeEmptyDOMElement()
  })

  // Regression: the chart had no value axis, no medians and no key, so it showed
  // that groups differed but never by how much, or what the box and lines meant.
  describe('reading the values', () => {
    const rows = [
      makeSnapshotRow({ deviceId: 'a', region: 'Delhi', value: 40, stale: false }),
      makeSnapshotRow({ deviceId: 'b', region: 'Delhi', value: 60, stale: false }),
      makeSnapshotRow({ deviceId: 'c', region: 'Pune', value: 20, stale: false }),
      makeSnapshotRow({ deviceId: 'd', region: 'Pune', value: 30, stale: false }),
    ]

    it('puts the highest and lowest values on an axis', () => {
      render(<BoxPlotBody rows={rows} groupBy="region" unit="°C" decimals={0} />)
      expect(screen.getByText('60 °C')).toBeInTheDocument()
      expect(screen.getByText('20 °C')).toBeInTheDocument()
    })

    // Regression: with one device in scope the highest and lowest values are the
    // same, and the axis drew that label twice in one place, which React reports
    // as two children with the same key.
    it('labels a single value once', () => {
      const errors = vi.spyOn(console, 'error').mockImplementation(() => {})
      render(<BoxPlotBody rows={[makeSnapshotRow({ value: 61.2, stale: false })]} groupBy="region" unit="°C" decimals={1} />)
      expect(screen.getAllByText('61.2 °C')).toHaveLength(1)
      expect(errors).not.toHaveBeenCalled()
      errors.mockRestore()
    })

    it("writes each group's median under its name", () => {
      render(<BoxPlotBody rows={rows} groupBy="region" unit="°C" decimals={0} />)
      expect(screen.getByText('median 50 °C')).toBeInTheDocument() // Delhi: 40 and 60
      expect(screen.getByText('median 25 °C')).toBeInTheDocument() // Pune: 20 and 30
    })

    it('explains the box, the line and the whiskers in words', () => {
      render(<BoxPlotBody rows={rows} groupBy="region" decimals={0} />)
      expect(screen.getByText('box = middle half of devices, line = median, whiskers = lowest to highest')).toBeInTheDocument()
    })
  })
})

describe('BoxPlotBody stale readings', () => {
  it('draws no box for them when ungrouped', () => {
    const rows = [makeSnapshotRow({ deviceId: 'a' }), makeSnapshotRow({ deviceId: 'b', stale: true, health: 'dead' })]
    render(<BoxPlotBody rows={rows} decimals={0} />)
    expect(screen.getByRole('img', { name: /1 groups/ })).toBeInTheDocument()
  })
})

describe('BoxPlotBody limits', () => {
  const rows = [
    makeSnapshotRow({ deviceId: 'a', region: 'Delhi', value: 40, stale: false }),
    makeSnapshotRow({ deviceId: 'b', region: 'Delhi', value: 60, stale: false }),
    makeSnapshotRow({ deviceId: 'c', region: 'Delhi', value: 999, stale: true }),
  ]

  it('draws a limit across every group at its height, and names one off the scale', () => {
    const { container } = render(<BoxPlotBody rows={rows} groupBy="region" unit="°C" decimals={0} thresholds={[{ value: 50, level: 'warn' }, { value: 70, level: 'crit' }]} />)
    const lines = container.querySelectorAll('[data-limit]')
    expect(lines).toHaveLength(1)
    // 50 is halfway between the ends, so halfway down the 6 to 58 drawing.
    expect(Number(lines[0]!.getAttribute('y1'))).toBeCloseTo(32)
    expect(lines[0]!.getAttribute('y2')).toBe(lines[0]!.getAttribute('y1'))
    const legend = screen.getByRole('list', { name: 'Legend' })
    expect(legend).toHaveTextContent('warning at 50 °C')
    expect(legend).toHaveTextContent('critical at 70 °C, above this range')
  })
})
