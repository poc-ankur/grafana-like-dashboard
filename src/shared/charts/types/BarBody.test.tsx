/** BarBody — a stale series' bar must read differently from a live one. */

import { render, screen } from '@testing-library/react'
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

  // Regression: thin coloured lines crossed the bars with nothing saying what
  // they were.
  it('names each threshold marker, with its value and level', () => {
    const series = [makeSeries({ key: 'a', label: 'A', points: [[0, 50]] })]
    render(<BarBody series={series} unit="°C" decimals={0} thresholds={[{ value: 55, level: 'warn' }, { value: 62, level: 'crit' }]} />)
    const legend = screen.getByRole('list', { name: 'Legend' })
    expect(legend).toHaveTextContent('warning at 55 °C')
    expect(legend).toHaveTextContent('critical at 62 °C')
  })

  it('has no legend when there are no thresholds to name', () => {
    const series = [makeSeries({ key: 'a', label: 'A', points: [[0, 50]] })]
    render(<BarBody series={series} decimals={0} thresholds={[]} />)
    expect(screen.queryByRole('list', { name: 'Legend' })).not.toBeInTheDocument()
  })

  it('writes a whole-number threshold without trailing zeros', () => {
    const series = [makeSeries({ key: 'a', label: 'A', points: [[0, 50]] })]
    render(<BarBody series={series} unit="°C" decimals={1} thresholds={[{ value: 85, level: 'warn' }]} />)
    expect(screen.getByRole('list', { name: 'Legend' })).toHaveTextContent('warning at 85 °C')
  })
})
