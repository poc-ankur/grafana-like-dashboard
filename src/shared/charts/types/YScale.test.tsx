/** YScale — value labels beside a stretched drawing, each at its value's height. */

import { render } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { YScale } from './YScale'

describe('YScale', () => {
  it('places each label at its own percentage of the height', () => {
    const { container } = render(<YScale labels={[{ at: 10, text: '83 °C' }, { at: 90, text: '61 °C' }]} />)
    const spans = [...container.querySelectorAll('span')]
    expect(spans.map((s) => s.textContent)).toEqual(['83 °C', '61 °C'])
    expect(spans[0]!.style.top).toBe('10%')
    expect(spans[1]!.style.top).toBe('90%')
  })

  it('is as wide as its longest label, so the drawing beside it does not shift', () => {
    const { container } = render(<YScale labels={[{ at: 0, text: '9' }, { at: 100, text: '127.2 °C' }]} />)
    expect((container.firstElementChild as HTMLElement).style.width).toBe('8ch')
  })

  it('is decoration for assistive tech: the chart names its own range', () => {
    const { container } = render(<YScale labels={[{ at: 0, text: '1' }]} />)
    expect(container.firstElementChild).toHaveAttribute('aria-hidden', 'true')
  })

  it('keeps two labels that read the same at different heights', () => {
    const { container } = render(<YScale labels={[{ at: 5, text: '61 °C' }, { at: 95, text: '61 °C' }]} />)
    expect(container.querySelectorAll('span')).toHaveLength(2)
  })

  it('renders nothing without labels', () => {
    const { container } = render(<YScale labels={[]} />)
    expect(container).toBeEmptyDOMElement()
  })
})
