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

  // Regression: the axes were named with arrows but had no values, and the
  // colours had no key.
  describe('reading the axes', () => {
    const rows = [
      makeSnapshotRow({ deviceId: 'a', stale: false, health: 'live', value: 10, extraValues: [100] }),
      makeSnapshotRow({ deviceId: 'b', stale: false, health: 'degraded', value: 90, extraValues: [2800] }),
    ]
    const props = { rows, stream: 'vehicle', field: 'speed_kmph', extraFields: ['regen_power_w'], decimals: 0 }

    it('gives each axis its range, in its own unit', () => {
      render(<BubbleScatterBody {...props} />)
      expect(screen.getByText('Speed → 10 to 90 km/h')).toBeVisible()
      expect(screen.getByText('↑ Regen power 100 to 2,800 W')).toBeVisible()
    })

    it('has a legend naming the point colours in use', () => {
      render(<BubbleScatterBody {...props} />)
      const legend = screen.getByRole('list', { name: 'Legend' })
      expect(legend).toHaveTextContent('live 1')
      expect(legend).toHaveTextContent('degraded 1')
    })
  })
})

describe('BubbleScatterBody limits', () => {
  it('draws the first field’s limit across X, and names one off the scale', () => {
    const rows = [
      makeSnapshotRow({ deviceId: 'a', stale: false, value: 0, extraValues: [100] }),
      makeSnapshotRow({ deviceId: 'b', stale: false, value: 100, extraValues: [2800] }),
    ]
    const { container } = render(
      <BubbleScatterBody rows={rows} stream="vehicle" field="speed_kmph" extraFields={['regen_power_w']} decimals={0} thresholds={[{ value: 50, level: 'warn' }, { value: 120, level: 'crit' }]} />,
    )
    const lines = container.querySelectorAll('[data-limit]')
    expect(lines).toHaveLength(1)
    expect(Number(lines[0]!.getAttribute('x1'))).toBeCloseTo(50)
    expect(lines[0]!.getAttribute('x2')).toBe(lines[0]!.getAttribute('x1'))
    const legend = screen.getByRole('list', { name: 'Limits' })
    expect(legend).toHaveTextContent('warning at 50 km/h')
    expect(legend).toHaveTextContent('critical at 120 km/h, above this range')
  })
})
