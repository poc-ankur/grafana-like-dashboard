/**
 * Every chart but the table draws itself in. A mark that carries a chart-* class
 * is what motion.css animates; the table is read, so it must not move.
 */

import { render } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import { makeFreshness, makeSeries, makeSnapshotRow } from '../../test/factories'
import { BarBody } from './types/BarBody'
import { VIZ_REGISTRY } from './registry'
import type { ChartProps } from './types/shared'

vi.mock('./UplotChart', () => ({ UplotChart: () => null }))

const props: ChartProps = {
  series: [makeSeries({ key: 'live' })],
  rows: [makeSnapshotRow({ deviceId: 'LIVE-1', extraValues: [12, 20] }), makeSnapshotRow({ deviceId: 'LIVE-2', value: 40, extraValues: [14, 30] })],
  unit: '%',
  decimals: 1,
  thresholds: [],
  stream: 'vehicle',
  field: 'mode',
  min: 0,
  max: 100,
  onPickDevice: () => {},
  fill: false,
  themeKey: 'light',
  outliers: [],
  groupBy: null,
  freshness: makeFreshness({ totalCount: 10, staleCount: 2 }),
  extraFields: ['pack_voltage_v', 'soc_pct'],
  bandMin: [makeSeries({ key: 'live' })],
  bandMax: [makeSeries({ key: 'live' })],
  previousRows: [makeSnapshotRow({ deviceId: 'LIVE-1', value: 10 })],
}

const moving = '[class*="chart-"]'

describe('chart motion', () => {
  const still = ['table', 'timeseries', 'map']
  it.each((Object.keys(VIZ_REGISTRY) as Array<keyof typeof VIZ_REGISTRY>).filter((id) => !still.includes(id)))('%s draws itself in', (id) => {
    const { Body } = VIZ_REGISTRY[id]
    const { container } = render(<Body {...props} />)
    expect(container.querySelector(moving)).not.toBeNull()
  })

  it('leaves the table still', () => {
    const { Body } = VIZ_REGISTRY.table
    const { container } = render(<Body {...props} />)
    expect(container.querySelector(moving)).toBeNull()
  })

  it('brings bars in one after another', () => {
    const series = [makeSeries({ key: 'a' }), makeSeries({ key: 'b' })]
    const { container } = render(<BarBody series={series} unit="%" decimals={1} thresholds={[]} />)
    const marks = [...container.querySelectorAll<HTMLElement>('.chart-wipe-x')].map((el) => el.style.getPropertyValue('--mark'))
    expect(marks).toEqual(['0', '1'])
  })
})
