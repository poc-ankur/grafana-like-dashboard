/** GeoScatterBody — a point per live device at its lat/lon, excluding stale
 *  readings the same way every other snapshot type does. */

import { render, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { makeSnapshotRow } from '../../../test/factories'
import { GeoScatterBody } from './GeoScatterBody'

describe('GeoScatterBody', () => {
  it('asks for a second field when none is set', () => {
    render(<GeoScatterBody rows={[makeSnapshotRow()]} extraFields={[]} />)
    expect(screen.getByText(/pick longitude/i)).toBeVisible()
  })

  it('plots one point per live device, excluding stale ones', () => {
    const rows = [
      makeSnapshotRow({ deviceId: 'LIVE-1', stale: false, value: 12.9, extraValues: [77.6] }),
      makeSnapshotRow({ deviceId: 'DEAD-1', stale: true, value: 13.0, extraValues: [77.7] }),
    ]
    const { container } = render(<GeoScatterBody rows={rows} extraFields={['lon']} />)
    expect(container.querySelectorAll('circle')).toHaveLength(1)
    expect(screen.getByRole('img', { name: /1 devices by location/ })).toBeInTheDocument()
  })

  it('renders nothing when no live device has a longitude value', () => {
    const rows = [makeSnapshotRow({ stale: false, extraValues: undefined })]
    const { container } = render(<GeoScatterBody rows={rows} extraFields={['lon']} />)
    expect(container).toBeEmptyDOMElement()
  })
})
