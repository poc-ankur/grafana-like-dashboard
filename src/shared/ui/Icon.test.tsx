/** Icon — decorative, from a closed set, rendered from the Font Awesome font. */

import { render } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { Icon } from './Icon'

describe('Icon', () => {
  it('renders the solid Font Awesome class for a named icon', () => {
    const { container } = render(<Icon name="delete" />)
    expect(container.querySelector('i')).toHaveClass('fa-solid', 'fa-trash')
  })

  it('is always hidden from assistive tech — meaning lives in text or an aria-label beside it', () => {
    const { container } = render(<Icon name="edit" />)
    expect(container.querySelector('i')).toHaveAttribute('aria-hidden', 'true')
  })

  it('passes extra classes through for size and colour', () => {
    const { container } = render(<Icon name="dot" className="text-ok text-[8px]" />)
    expect(container.querySelector('i')).toHaveClass('fa-circle', 'text-ok')
  })

  // Maximize and minimize are one control in two states, so the glyphs must
  // mirror each other rather than come from unrelated families.
  it('draws maximize and minimize as a matching pair of arrows', () => {
    const { container } = render(
      <>
        <Icon name="expand" />
        <Icon name="compress" />
      </>,
    )
    const [max, min] = container.querySelectorAll('i')
    expect(max).toHaveClass('fa-up-right-and-down-left-from-center')
    expect(min).toHaveClass('fa-down-left-and-up-right-to-center')
  })
})
