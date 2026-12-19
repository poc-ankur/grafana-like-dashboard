/** BubbleScatterBody — one point per live device, excludes stale rows, asks
 *  for a second field rather than drawing a 1-axis scatter. */

import { render, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { makeSnapshotRow } from '../../../test/factories'
import { BubbleScatterBody } from './BubbleScatterBody'

describe('BubbleScatterBody', () => {
  it('asks for a second field when none is set', () => {
    render(<BubbleScatterBody rows={[makeSnapshotRow()]} stream="battery" field="soc_pct" extraFields={[]} decimals={1} />)
    expect(screen.getByText(/Pick a second field/)).toBeVisible()
  })

  it('plots one point per live device, excluding stale ones', () => {
    const rows = [
      makeSnapshotRow({ deviceId: 'LIVE-1', stale: false, value: 50, extraValues: [60] }),
      makeSnapshotRow({ deviceId: 'DEAD-1', stale: true, value: 99, extraValues: [10] }),
    ]
    const { container } = render(
      <BubbleScatterBody rows={rows} stream="battery" field="soc_pct" extraFields={['pack_voltage_v']} decimals={1} />,
    )
    expect(container.querySelectorAll('circle')).toHaveLength(1)
    expect(screen.getByRole('img', { name: /1 devices/ })).toBeInTheDocument()
  })

  it('renders nothing when no live device has the second field', () => {
    const rows = [makeSnapshotRow({ stale: false, extraValues: undefined })]
    const { container } = render(
      <BubbleScatterBody rows={rows} stream="battery" field="soc_pct" extraFields={['pack_voltage_v']} decimals={1} />,
    )
    expect(container).toBeEmptyDOMElement()
  })
})
