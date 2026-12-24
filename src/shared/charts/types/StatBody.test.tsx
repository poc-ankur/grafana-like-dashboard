/** StatBody — the number and its sparkline must read differently when stale. */

import { render, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { makeSeries, makeStaleSeries } from '../../../test/factories'
import { StatBody } from './StatBody'

describe('StatBody', () => {
  it('renders the live value and sparkline in the live colour, not stale', () => {
    const series = [makeSeries({ stale: false })]
    const { container } = render(<StatBody series={series} decimals={1} thresholds={[]} />)
    const value = container.querySelector('.font-mono.text-\\[clamp\\(26px\\,5cqw\\,40px\\)\\]') as HTMLElement
    expect(value.style.color).toBe('var(--color-ink)')
    const path = container.querySelector('path[data-line]') as SVGPathElement
    expect(path.getAttribute('stroke')).toBe('var(--color-series-1)')
    expect(container.querySelector('path[data-area]')).not.toBeNull()
  })

  it('renders a stale series in the stale colour, both the number and the sparkline', () => {
    const series = [makeStaleSeries()]
    const { container } = render(<StatBody series={series} decimals={1} thresholds={[]} />)
    const value = container.querySelector('.font-mono.text-\\[clamp\\(26px\\,5cqw\\,40px\\)\\]') as HTMLElement
    expect(value.style.color).toBe('var(--color-stale)')
    const path = container.querySelector('path[data-line]') as SVGPathElement
    expect(path.getAttribute('stroke')).toBe('var(--color-stale)')
    expect(container.querySelector('path[data-area]')).toBeNull()
    expect(container).not.toHaveTextContent('over the window')
  })

  it('shows the change as a neutral chip with its sign', () => {
    const { container } = render(<StatBody series={[makeSeries()]} decimals={1} thresholds={[]} />)
    expect(container).toHaveTextContent('+11.0over the window')
    expect(container.querySelector('.rounded-full')).toHaveClass('bg-sunken')
    // Cut off as "over the wi…" on a narrow tile: hidden visually there instead.
    expect(screen.getByText('over the window')).toHaveClass('@max-[200px]:sr-only')
  })
})
