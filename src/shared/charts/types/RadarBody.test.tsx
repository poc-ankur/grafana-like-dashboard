/** RadarBody — needs at least three axes to mean anything; draws a second,
 *  comparison polygon only once the previous period has actually loaded. */

import { render, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { makeSnapshotRow } from '../../../test/factories'
import { RadarBody } from './RadarBody'

describe('RadarBody', () => {
  it('asks for more fields when there are fewer than three axes', () => {
    render(<RadarBody rows={[makeSnapshotRow()]} stream="battery" field="soc_pct" extraFields={['pack_voltage_v']} />)
    expect(screen.getByText(/at least two more fields/)).toBeVisible()
  })

  it('draws one polygon from the live rows when there is no previous period yet', () => {
    const rows = [makeSnapshotRow({ stale: false, value: 50, extraValues: [50, 40] })]
    const { container } = render(
      <RadarBody rows={rows} stream="battery" field="soc_pct" extraFields={['pack_voltage_v', 'soh_pct']} />,
    )
    // One polygon (current) plus the three reference gridlines.
    expect(container.querySelectorAll('polygon')).toHaveLength(4)
  })

  it('draws a second polygon once the previous period has loaded', () => {
    const rows = [makeSnapshotRow({ stale: false, value: 50, extraValues: [50, 40] })]
    const previousRows = [makeSnapshotRow({ stale: false, value: 45, extraValues: [48, 38] })]
    const { container } = render(
      <RadarBody rows={rows} previousRows={previousRows} stream="battery" field="soc_pct" extraFields={['pack_voltage_v', 'soh_pct']} />,
    )
    expect(container.querySelectorAll('polygon')).toHaveLength(5)
  })

  it('renders nothing when every row is stale', () => {
    const rows = [makeSnapshotRow({ stale: true })]
    const { container } = render(
      <RadarBody rows={rows} stream="battery" field="soc_pct" extraFields={['pack_voltage_v', 'soh_pct']} />,
    )
    expect(container).toBeEmptyDOMElement()
  })
})
