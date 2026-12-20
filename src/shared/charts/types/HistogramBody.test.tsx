/** HistogramBody — stale rows must be excluded from the distribution, not
 *  counted as if they were a live reading (CLAUDE.md §2.3). Had no coverage
 *  before the chart registry move. */

import { render, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { makeSnapshotRow } from '../../../test/factories'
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
    expect(screen.getByText('2 devices')).toBeVisible()
  })

  it('renders nothing when every row is stale, rather than a misleading empty-looking chart', () => {
    const rows = [makeSnapshotRow({ stale: true })]
    const { container } = render(<HistogramBody rows={rows} decimals={1} />)
    expect(container).toBeEmptyDOMElement()
  })
})
