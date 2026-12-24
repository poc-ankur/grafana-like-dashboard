/** TimeseriesBody — extracted from Panel.tsx's inline JSX during the chart
 *  registry move. The legend is the one part that's unit-testable without a
 *  canvas; confirms a stale series is labelled "(stale)" and never shares a
 *  live series' solid swatch. */

import { render, screen } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import { makeSeries, makeStaleSeries } from '../../../test/factories'
import { TimeseriesBody } from './TimeseriesBody'

// UplotChart constructs a real uPlot instance, which schedules its first draw
// as a microtask against the canvas 2D context — jsdom has no canvas backend
// (see src/test/setup.ts), so that draw throws asynchronously regardless of
// what this test asserts. The legend below it is what's actually testable
// without a canvas; the chart itself is exercised in e2e/dashboard.spec.ts.
vi.mock('../UplotChart', () => ({ UplotChart: () => null }))

describe('TimeseriesBody', () => {
  it('labels a stale series "(stale)" in the legend and gives it a dashed swatch, not a solid colour', () => {
    const series = [
      makeSeries({ key: 'live', label: 'Live device' }),
      makeStaleSeries({ key: 'dead', label: 'Dead device' }),
    ]
    const { container } = render(
      <TimeseriesBody series={series} thresholds={[]} fill={false} themeKey="light" outliers={[]} />,
    )
    expect(screen.getByText(/Dead device/)).toHaveTextContent('Dead device (stale)')
    expect(screen.getByText('Live device')).not.toHaveTextContent('(stale)')

    const [live, stale] = [...container.querySelectorAll('li line')]
    expect(live!.getAttribute('stroke')).toBe('var(--color-series-1)')
    expect(live!.hasAttribute('stroke-dasharray')).toBe(false)
    expect(stale!.getAttribute('stroke')).toBe('var(--color-stale)')
    expect(stale!.getAttribute('stroke-dasharray')).toBe('2 4')
  })

  it('gives live series different dash patterns, not only different colours', () => {
    const series = ['a', 'b', 'c', 'd'].map((key) => makeSeries({ key, label: key }))
    const { container } = render(<TimeseriesBody series={series} thresholds={[]} fill={false} themeKey="light" outliers={[]} />)
    const dashes = [...container.querySelectorAll('li line')].map((l) => l.getAttribute('stroke-dasharray'))
    expect(new Set(dashes).size).toBe(4)
  })

  it('shows no legend at all for a single series', () => {
    const series = [makeSeries()]
    render(<TimeseriesBody series={series} thresholds={[]} fill={false} themeKey="light" outliers={[]} />)
    expect(screen.queryByRole('list')).toBeNull()
  })

  it('in a filled panel the chart takes the remaining height and the legend keeps its own row, so it is never clipped', () => {
    const series = [makeSeries({ key: 'a', label: 'EV-2W-A1' }), makeSeries({ key: 'b', label: 'EV-2W-B1' })]
    const { container } = render(
      <TimeseriesBody series={series} thresholds={[]} fill themeKey="light" outliers={[]} />,
    )
    expect(container.firstElementChild).toHaveClass('flex', 'h-full', 'flex-col')
    expect(container.firstElementChild!.firstElementChild).toHaveClass('flex-1', 'min-h-0')
    expect(screen.getByRole('list')).toHaveClass('shrink-0')
    expect(screen.getByText('EV-2W-A1')).toBeInTheDocument()
    expect(screen.getByText('EV-2W-B1')).toBeInTheDocument()
  })
})

describe('TimeseriesBody — key for the rings', () => {
  const one = [{ key: 'a', label: 'Fleet', stale: false, lastAt: 2, deviceCount: 1, staleCount: 0, points: [[1, 2], [2, 9]] as [number, number][] }]

  it('names the ring when there is one, even on a single line', () => {
    render(<TimeseriesBody series={one} thresholds={[]} fill={false} themeKey="light" outliers={[{ key: 'a', at: 2, value: 9, zScore: 3 }]} />)
    expect(screen.getByText('Unusual value')).toBeInTheDocument()
    expect(screen.queryByText('Fleet')).not.toBeInTheDocument()
  })

  it('takes no room when there is none', () => {
    render(<TimeseriesBody series={one} thresholds={[]} fill={false} themeKey="light" outliers={[]} />)
    expect(screen.queryByRole('list')).not.toBeInTheDocument()
  })
})
