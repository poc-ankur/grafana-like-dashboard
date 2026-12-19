/** TreemapBody — one rectangle per group, area reflecting the summed value,
 *  stale rows excluded from the sum (region/model/firmware groupings). */

import { render, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { makeSnapshotRow } from '../../../test/factories'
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
