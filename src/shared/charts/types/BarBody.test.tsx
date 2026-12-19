/** BarBody — a stale series' bar must read differently from a live one. */

import { render } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { makeSeries, makeStaleSeries } from '../../../test/factories'
import { BarBody } from './BarBody'

describe('BarBody', () => {
  it('colours a stale bar with the stale colour regardless of its threshold level', () => {
    const series = [
      makeSeries({ key: 'live', label: 'Live device', points: [[0, 100]], stale: false }),
      makeStaleSeries({ key: 'dead', label: 'Dead device', points: [[0, 100]] }),
    ]
    const { container } = render(<BarBody series={series} decimals={1} thresholds={[]} />)
    const fills = [...container.querySelectorAll('li .relative > span')] as HTMLElement[]
    const byLabel = new Map(
      [...container.querySelectorAll('li')].map((li, i) => [li.querySelector('span')!.textContent, fills[i]!]),
    )
    expect(byLabel.get('Dead device')!.style.background).toBe('var(--color-stale)')
    expect(byLabel.get('Live device')!.style.background).not.toBe('var(--color-stale)')
  })
})
