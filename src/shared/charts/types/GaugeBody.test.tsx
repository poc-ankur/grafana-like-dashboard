/** GaugeBody — the arc and the number must both read differently when stale,
 *  never the live threshold colour. (No test covered this before the chart
 *  registry move; the arc already handled it, the number's own colour did
 *  not — fixed here alongside the move.) */

import { render } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { makeSeries, makeStaleSeries } from '../../../test/factories'
import { GaugeBody } from './GaugeBody'

describe('GaugeBody', () => {
  it('draws the arc and the number in the live colour when not stale', () => {
    const series = [makeSeries({ stale: false, points: [[0, 50]] })]
    const { container } = render(<GaugeBody series={series} decimals={1} thresholds={[]} min={0} max={100} />)
    const paths = container.querySelectorAll('path')
    const valuePath = paths[paths.length - 1]!
    expect(valuePath.getAttribute('stroke')).not.toBe('var(--color-stale)')
  })

  it('draws the arc and the number in the stale colour, not the live or threshold colour', () => {
    const series = [makeStaleSeries({ points: [[0, 50]] })]
    const { container } = render(<GaugeBody series={series} decimals={1} thresholds={[{ value: 10, level: 'warn' }]} min={0} max={100} />)
    const paths = container.querySelectorAll('path')
    const valuePath = paths[paths.length - 1]!
    expect(valuePath.getAttribute('stroke')).toBe('var(--color-stale)')
    const number = container.querySelector('.font-mono.text-\\[22px\\]') as HTMLElement
    expect(number.style.color).toBe('var(--color-stale)')
  })

  it('shows min / avg / max computed from the same points the needle reads', () => {
    const series = [makeSeries({ points: [[0, 40], [1, 60], [2, 80]] })]
    const { container } = render(<GaugeBody series={series} decimals={1} thresholds={[]} min={0} max={100} />)
    const stats = Array.from(container.querySelectorAll('dl > div')).map((d) => d.textContent)
    expect(stats).toEqual(['40.0Min', '60.0Avg', '80.0Max'])
  })

  it('shows no min / avg / max from a single reading, rather than three identical numbers', () => {
    const series = [makeSeries({ points: [[0, 50]] })]
    const { container } = render(<GaugeBody series={series} decimals={1} thresholds={[]} min={0} max={100} />)
    expect(container.querySelector('dl')).toBeNull()
  })

  it('has no fixed pixel cap on the dial, so it scales up with an expanded panel', () => {
    const series = [makeSeries({ points: [[0, 50]] })]
    const { container } = render(<GaugeBody series={series} decimals={1} thresholds={[]} min={0} max={100} />)
    const dial = container.querySelector('svg')!
    expect(dial.getAttribute('class')).not.toMatch(/max-w-\[/)
    expect(dial).toHaveClass('h-full', 'w-full')
  })
})
