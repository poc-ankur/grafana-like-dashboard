/** DonutBody — groups by the requested row field, excludes stale rows unless
 *  the grouping *is* health (where a stale slice is the point). */

import { render, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { makeSnapshotRow } from '../../../test/factories'
import { DonutBody } from './DonutBody'

describe('DonutBody', () => {
  it('groups by health by default, keeping stale and dead as their own slices', () => {
    const rows = [
      makeSnapshotRow({ deviceId: 'a', health: 'live', stale: false }),
      makeSnapshotRow({ deviceId: 'b', health: 'live', stale: false }),
      makeSnapshotRow({ deviceId: 'c', health: 'stale', stale: true }),
    ]
    render(<DonutBody rows={rows} />)
    expect(screen.getByText(/^live ·/)).toBeVisible()
    expect(screen.getByText(/^stale ·/)).toBeVisible()
    expect(screen.getByText('3')).toBeVisible() // centre total
  })

  it('groups by region when asked, excluding stale rows from the count', () => {
    const rows = [
      makeSnapshotRow({ deviceId: 'a', region: 'Delhi', stale: false }),
      makeSnapshotRow({ deviceId: 'b', region: 'Pune', stale: false }),
      makeSnapshotRow({ deviceId: 'c', region: 'Delhi', stale: true }),
    ]
    render(<DonutBody rows={rows} groupBy="region" />)
    // Only the two live rows count — 1 Delhi, 1 Pune, both 50%.
    expect(screen.getByText('2')).toBeVisible()
    expect(screen.getAllByText(/50 %/)).toHaveLength(2)
  })

  it('renders nothing when there are no rows to show', () => {
    const { container } = render(<DonutBody rows={[]} />)
    expect(container).toBeEmptyDOMElement()
  })

  // Regression: the ring was capped at 160px wide, so an expanded panel showed a
  // small ring floating in empty space. It now scales to the room it is given.
  it('has no fixed pixel cap on the ring, so it can scale up with its panel', () => {
    render(<DonutBody rows={[makeSnapshotRow({ deviceId: 'a', health: 'live', stale: false })]} />)
    const ring = screen.getByRole('img')
    expect(ring.getAttribute('class')).not.toMatch(/max-w-\[/)
    expect(ring).toHaveClass('h-full', 'w-full')
  })
})
