/** Bars sit on pale tracks, and zero stays visibly zero. */

import { render } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { makeFreshness, makeSnapshotRow } from '../../../test/factories'
import { DonutBody } from './DonutBody'
import { FunnelBody } from './FunnelBody'
import { HistogramBody } from './HistogramBody'
import { TreemapBody } from './TreemapBody'

describe('bar tracks', () => {
  it('draws no stub for an empty histogram band', () => {
    const rows = [1, 1, 1, 1, 10].map((value, i) => makeSnapshotRow({ deviceId: `d${i}`, value, stale: false }))
    const { container } = render(<HistogramBody rows={rows} decimals={0} />)
    const heights = [...container.querySelectorAll<HTMLElement>('[data-bar]')].map((b) => b.style.height)
    expect(heights).toContain('0%')
    expect(heights).toContain('100%')
  })

  it('leaves a funnel stage of zero empty', () => {
    const { container } = render(
      <FunnelBody rows={[]} freshness={makeFreshness({ totalCount: 10, staleCount: 10 })} thresholds={[]} />,
    )
    const widths = [...container.querySelectorAll<HTMLElement>('li > div:last-child > div')].map((b) => b.style.width)
    expect(widths).toEqual(['100%', '0%', '0%', '0%'])
  })

  it('gives each donut legend entry a bar of its share', () => {
    const rows = ['a', 'b'].map((id, i) => makeSnapshotRow({ deviceId: id, health: i ? 'dead' : 'live', stale: false }))
    const { container } = render(<DonutBody rows={rows} />)
    expect([...container.querySelectorAll<HTMLElement>('[data-share]')].map((b) => b.style.width)).toEqual(['50%', '50%'])
  })

  it('shades a treemap from the view ramp, strongest for the largest', () => {
    const rows = [
      makeSnapshotRow({ deviceId: 'a', region: 'Delhi', value: 90 }),
      makeSnapshotRow({ deviceId: 'b', region: 'Pune', value: 10 }),
    ]
    const { container } = render(<TreemapBody rows={rows} groupBy="region" decimals={0} />)
    expect([...container.querySelectorAll('rect')].map((r) => r.getAttribute('fill'))).toEqual([
      'var(--color-ramp-3)',
      'var(--color-ramp-2)',
    ])
  })
})
