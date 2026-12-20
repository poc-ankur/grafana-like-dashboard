/** BoxPlotBody — quartiles per group, stale rows excluded from the
 *  distribution so one old reading can't stretch every group's scale. */

import { render, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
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
})
