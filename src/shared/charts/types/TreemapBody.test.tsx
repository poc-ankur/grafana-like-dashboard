/** TreemapBody — one rectangle per group, area reflecting the summed value,
 *  stale rows excluded from the sum (region/model/firmware groupings). */

import { render, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { makeFreshness, makeSnapshotRow } from '../../../test/factories'
import { TreemapBody } from './TreemapBody'

describe('TreemapBody', () => {
  it('renders one rectangle per group and labels the total', () => {
    const rows = [
      makeSnapshotRow({ deviceId: 'a', region: 'Delhi', value: 30, stale: false }),
      makeSnapshotRow({ deviceId: 'b', region: 'Pune', value: 10, stale: false }),
    ]
    const { container } = render(<TreemapBody rows={rows} groupBy="region" decimals={1} />)
    expect(container.querySelectorAll('rect')).toHaveLength(2)
    expect(screen.getByText(/40(\.0)? across 2 sampled devices/)).toBeVisible()
  })

  it('excludes a stale row from the summed value', () => {
    const rows = [
      makeSnapshotRow({ deviceId: 'a', region: 'Delhi', value: 30, stale: false }),
      makeSnapshotRow({ deviceId: 'b', region: 'Delhi', value: 99999, stale: true }),
    ]
    const { container } = render(<TreemapBody rows={rows} groupBy="region" decimals={1} />)
    expect(container.querySelectorAll('rect')).toHaveLength(1)
    expect(screen.getByText(/^30(\.0)? across 1 sampled device/)).toBeVisible()
  })

  it('renders nothing when there is no positive value to show', () => {
    const rows = [makeSnapshotRow({ stale: true })]
    const { container } = render(<TreemapBody rows={rows} groupBy="region" decimals={1} />)
    expect(container).toBeEmptyDOMElement()
  })
})

describe('TreemapBody honesty', () => {
  it('does not say "sampled" when the rows cover the fleet', () => {
    const rows = [makeSnapshotRow({ region: 'Delhi', value: 30 })]
    render(<TreemapBody rows={rows} groupBy="region" decimals={1} freshness={makeFreshness({ totalCount: 1 })} />)
    expect(screen.getByText(/across 1 device$/)).toBeVisible()
  })

  it('leaves stale readings out of the total when ungrouped', () => {
    const rows = [makeSnapshotRow({ deviceId: 'a', value: 30 }), makeSnapshotRow({ deviceId: 'b', value: 99, stale: true, health: 'dead' })]
    render(<TreemapBody rows={rows} decimals={0} />)
    expect(screen.getByText(/^30 across 1 /)).toBeVisible()
  })
})
