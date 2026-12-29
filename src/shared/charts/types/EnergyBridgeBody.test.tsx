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

  // Regression: bars with names but no numbers, in 10px text.
  it('writes each bar\'s value under its name, with the sign on changes', () => {
    const rows = [
      makeSnapshotRow({ deviceId: 'a', region: 'Delhi', value: 30, stale: false }),
      makeSnapshotRow({ deviceId: 'b', region: 'Pune', value: 5, stale: false }),
    ]
    const previousRows = [
      makeSnapshotRow({ deviceId: 'a', region: 'Delhi', value: 20, stale: false }),
      makeSnapshotRow({ deviceId: 'b', region: 'Pune', value: 12, stale: false }),
    ]
    render(<EnergyBridgeBody rows={rows} previousRows={previousRows} groupBy="region" unit="kWh" decimals={0} />)

    expect(screen.getByText('32 kWh')).toBeVisible() // Previous: 20 + 12
    expect(screen.getByText('+10 kWh')).toBeVisible() // Delhi rose
    expect(screen.getByText('-7 kWh')).toBeVisible() // Pune fell
    expect(screen.getByText('35 kWh')).toBeVisible() // Current: 30 + 5
  })

  it('keeps its labels at the 12px minimum the rest of the app uses', () => {
    const rows = [makeSnapshotRow({ deviceId: 'a', region: 'Delhi', value: 30, stale: false })]
    const previousRows = [makeSnapshotRow({ deviceId: 'a', region: 'Delhi', value: 20, stale: false })]
    const { container } = render(<EnergyBridgeBody rows={rows} previousRows={previousRows} groupBy="region" decimals={0} />)
    expect(container.querySelector('ul')!.className).not.toContain('text-[10px]')
  })
})

describe('EnergyBridgeBody stale readings', () => {
  it('leaves them out of the total when ungrouped', () => {
    const rows = [makeSnapshotRow({ deviceId: 'a', value: 30 }), makeSnapshotRow({ deviceId: 'b', value: 99, stale: true, health: 'dead' })]
    render(<EnergyBridgeBody rows={rows} decimals={0} />)
    expect(screen.getByText('30')).toBeVisible()
  })
})
