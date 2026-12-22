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

  // Regression: points were coloured with no key, no coordinates anywhere, and
  // devices left out as not reporting were never mentioned on the chart.
  describe('reading the map', () => {
    const rows = [
      makeSnapshotRow({ deviceId: 'a', stale: false, health: 'live', value: 12.8, extraValues: [77.5] }),
      makeSnapshotRow({ deviceId: 'b', stale: false, health: 'degraded', value: 13.1, extraValues: [77.8] }),
      makeSnapshotRow({ deviceId: 'c', stale: true, health: 'stale', value: 13.0, extraValues: [77.7] }),
    ]

    it('has a legend naming the colours in use, with counts', () => {
      render(<GeoScatterBody rows={rows} extraFields={['lon']} />)
      const legend = screen.getByRole('list', { name: 'Legend' })
      expect(legend).toHaveTextContent('live 1')
      expect(legend).toHaveTextContent('degraded 1')
      expect(legend).not.toHaveTextContent('stale') // the stale device is not plotted
    })

    it('states the latitude and longitude the picture covers', () => {
      render(<GeoScatterBody rows={rows} extraFields={['lon']} />)
      expect(screen.getByText('Latitude 12.80 to 13.10, longitude 77.50 to 77.80')).toBeVisible()
    })

    it('says how many devices are plotted and that those not reporting are left out', () => {
      render(<GeoScatterBody rows={rows} extraFields={['lon']} />)
      expect(screen.getByText('2 of 3 devices plotted; devices not reporting are left out')).toBeVisible()
    })

    it('adds no left-out note when every device is plotted', () => {
      render(<GeoScatterBody rows={rows.slice(0, 2)} extraFields={['lon']} />)
      expect(screen.queryByText(/left out/)).not.toBeInTheDocument()
    })
  })
})
