/** FunnelBody — "in fleet" and "reporting" are scope-wide truth from
 *  freshness, never the (possibly sampled) row count. */

import { render, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { makeFreshness, makeSnapshotRow } from '../../../test/factories'
import { FunnelBody } from './FunnelBody'

describe('FunnelBody', () => {
  it('uses freshness.totalCount for "in fleet", not the row sample size', () => {
    // A 1,200-device fleet, but only a handful of rows in this sample.
    const freshness = makeFreshness({ totalCount: 1200, staleCount: 59 })
    const rows = [makeSnapshotRow({ stale: false, health: 'live', value: 50 })]
    render(<FunnelBody rows={rows} freshness={freshness} thresholds={[]} />)
    expect(screen.getByText(/^1200 ·/)).toBeVisible()
  })

  it('computes "reporting" as totalCount minus staleCount', () => {
    const freshness = makeFreshness({ totalCount: 100, staleCount: 20 })
    const rows = [makeSnapshotRow({ stale: false, health: 'live', value: 50 })]
    render(<FunnelBody rows={rows} freshness={freshness} thresholds={[]} />)
    expect(screen.getByText(/^80 ·/)).toBeVisible()
  })

  it('marks the estimated stages with "≈", and the ground-truth stages without it', () => {
    const freshness = makeFreshness({ totalCount: 10, staleCount: 3 })
    const rows = [makeSnapshotRow({ stale: false, health: 'live', value: 50 })]
    render(<FunnelBody rows={rows} freshness={freshness} thresholds={[]} />)
    expect(screen.getByText('In fleet').nextSibling).not.toHaveTextContent('≈')
    expect(screen.getByText('Reporting').nextSibling).not.toHaveTextContent('≈')
    expect(screen.getAllByText(/≈/).length).toBe(2)
  })

  it('renders nothing when the fleet in scope is empty', () => {
    const { container } = render(<FunnelBody rows={[]} freshness={makeFreshness({ totalCount: 0 })} thresholds={[]} />)
    expect(container).toBeEmptyDOMElement()
  })
})

describe('FunnelBody exact counts', () => {
  it('drops the "≈" when the rows cover every reporting device', () => {
    const rows = [makeSnapshotRow({ deviceId: 'a' }), makeSnapshotRow({ deviceId: 'b' })]
    render(<FunnelBody rows={rows} freshness={makeFreshness({ totalCount: 3, staleCount: 1 })} thresholds={[]} />)
    expect(screen.queryByText(/≈/)).not.toBeInTheDocument()
  })
})
