/** EnergyBridgeBody — bridges from the previous period's total to this
 *  period's, falling back to a single current-total figure while the
 *  comparison query is still loading. */

import { render, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { makeSnapshotRow } from '../../../test/factories'
import { EnergyBridgeBody } from './EnergyBridgeBody'

describe('EnergyBridgeBody', () => {
  it('shows only the current total while the comparison period has not loaded', () => {
    const rows = [makeSnapshotRow({ value: 42, stale: false })]
    render(<EnergyBridgeBody rows={rows} decimals={1} />)
    expect(screen.getByText('42.0')).toBeVisible()
    expect(screen.getByText(/comparison loading/)).toBeVisible()
  })

  it('bridges from the previous total to the current one, one bar per changed group', () => {
    const rows = [
      makeSnapshotRow({ deviceId: 'a', region: 'Delhi', value: 30, stale: false }),
      makeSnapshotRow({ deviceId: 'b', region: 'Pune', value: 10, stale: false }),
    ]
    const previousRows = [
      makeSnapshotRow({ deviceId: 'a', region: 'Delhi', value: 20, stale: false }),
      makeSnapshotRow({ deviceId: 'b', region: 'Pune', value: 10, stale: false }),
    ]
    const { container } = render(<EnergyBridgeBody rows={rows} previousRows={previousRows} groupBy="region" decimals={1} />)
    // Previous (30 total) + Delhi (+10) + Current (40) — Pune didn't change,
    // so it contributes no bar of its own.
    expect(screen.getByRole('img', { name: /From 30\.0 to 40\.0, 1 changes/ })).toBeInTheDocument()
    expect(container.querySelectorAll('rect')).toHaveLength(3)
  })

  it('renders nothing when both periods are entirely empty', () => {
    const { container } = render(<EnergyBridgeBody rows={[]} previousRows={[]} decimals={1} />)
    expect(container).toBeEmptyDOMElement()
  })
})
