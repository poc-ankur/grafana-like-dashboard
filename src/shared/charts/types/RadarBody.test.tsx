/** RadarBody — needs at least three axes to mean anything; draws a second,
 *  comparison polygon only once the previous period has actually loaded. */

import { act, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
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

  // Regression: a polygon with no numbers. Each axis is scaled to its own range,
  // so the shape alone cannot say what any value actually is.
  describe('reading the axes', () => {
    const rows = [makeSnapshotRow({ stale: false, value: 3250, extraValues: [60, 75] })]
    const props = { rows, stream: 'motor', field: 'rpm', extraFields: ['torque_nm', 'motor_temp_c'] }

    it('lists each axis with its real value and where it sits in its range', () => {
      render(<RadarBody {...props} />)
      const legend = screen.getByRole('list', { name: 'Legend' })
      expect(legend).toHaveTextContent('Motor RPM 3,250 rpm · 50% of range') // 0..6500
      expect(legend).toHaveTextContent('Torque 60 Nm · 50% of range') // 0..120
      expect(legend).toHaveTextContent('Motor temperature 75 °C · 50% of range') // 20..130
    })

    it('explains the dashed outline only when a previous period is drawn', () => {
      const previousRows = [makeSnapshotRow({ stale: false, value: 3000, extraValues: [55, 70] })]
      const { rerender } = render(<RadarBody {...props} />)
      expect(screen.queryByText('dashed = previous period')).not.toBeInTheDocument()

      rerender(<RadarBody {...props} previousRows={previousRows} />)
      expect(screen.getByText('dashed = previous period')).toBeVisible()
    })
  })
})

describe('RadarBody labels', () => {
  afterEach(() => vi.unstubAllGlobals())

  it('sizes its axis labels from the panel it is measured in', () => {
    let measured: ResizeObserverCallback | null = null
    vi.stubGlobal('ResizeObserver', class {
      constructor(cb: ResizeObserverCallback) { measured = cb }
      observe() {}
      disconnect() {}
    })
    render(<RadarBody rows={[makeSnapshotRow({ stale: false, value: 50, extraValues: [50, 40] })]} stream='motor' field='rpm' extraFields={['torque_nm', 'motor_temp_c']} />)
    const label = screen.getByText('Torque')
    expect(label.style.fontSize).toBe('3.4px')
    act(() => measured!([{ contentRect: { width: 400, height: 200 } } as ResizeObserverEntry], {} as ResizeObserver))
    expect(label.style.fontSize).toBe('6px')
    expect(label).toHaveAttribute('text-anchor', 'start')
  })
})
