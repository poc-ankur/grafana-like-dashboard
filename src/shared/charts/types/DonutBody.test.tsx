/** DonutBody — groups by the requested row field, excludes stale rows unless
 *  the grouping *is* health (where a stale slice is the point). */

import { render, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { makeFreshness, makeSnapshotRow } from '../../../test/factories'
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

  // Regression: the centre said "200 devices" for a 1,200-device fleet, because
  // snapshot queries return a capped sample and the ring counted the sample as
  // if it were the fleet (while the footer, from the real counts, said 59/1200
  // were silent). A sample has to say it is one.
  describe('when the rows are only a sample of the fleet', () => {
    const sample = Array.from({ length: 200 }, (_, i) => makeSnapshotRow({ deviceId: `d${i}`, health: 'live', stale: false }))

    it('says "sampled" in the centre, not "devices", and states the real fleet size', () => {
      render(<DonutBody rows={sample} freshness={makeFreshness({ totalCount: 1200, staleCount: 59 })} />)
      expect(screen.getByText('sampled')).toBeVisible()
      expect(screen.queryByText('devices')).not.toBeInTheDocument()
      expect(screen.getByText('Sample of 200 of 1,200 devices')).toBeVisible()
    })

    it('names the sample in the accessible description too', () => {
      render(<DonutBody rows={sample} freshness={makeFreshness({ totalCount: 1200 })} />)
      expect(screen.getByRole('img', { name: /200 of 1,200 devices.*sample/i })).toBeInTheDocument()
    })
  })

  describe('when the rows are the whole fleet', () => {
    const all = Array.from({ length: 40 }, (_, i) => makeSnapshotRow({ deviceId: `p${i}`, health: 'live', stale: false }))

    it('says "devices" and adds no sample note', () => {
      render(<DonutBody rows={all} freshness={makeFreshness({ totalCount: 40 })} />)
      expect(screen.getByText('devices')).toBeVisible()
      expect(screen.queryByText(/^Sample of/)).not.toBeInTheDocument()
    })

    it('behaves as before when no fleet size is known', () => {
      render(<DonutBody rows={all} />)
      expect(screen.getByText('devices')).toBeVisible()
      expect(screen.queryByText(/^Sample of/)).not.toBeInTheDocument()
    })
  })
})
