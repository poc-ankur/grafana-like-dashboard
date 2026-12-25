/** Pointing at a control that is folded away asks whatever folds it to open. */

import { render } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import { findHelpTarget, UNFOLD_EVENT, unfoldFor } from './targets'

function folded() {
  const { container } = render(
    <div data-folded="">
      <button data-help="range">6h</button>
    </div>,
  )
  const heard = vi.fn()
  container.querySelector('[data-folded]')!.addEventListener(UNFOLD_EVENT, heard)
  return heard
}

describe('unfoldFor', () => {
  it('tells the folded ancestor of the target to open', () => {
    const heard = folded()
    unfoldFor('[data-help="range"]')
    expect(heard).toHaveBeenCalledTimes(1)
  })

  it('does nothing for a target that is not folded or not there', () => {
    const heard = folded()
    unfoldFor('[data-help="live"]')
    expect(heard).not.toHaveBeenCalled()
  })

  it('is what findHelpTarget does when nothing is drawn', () => {
    const heard = folded()
    // jsdom has no layout, so say the button is hidden, as the fold makes it.
    const button = document.querySelector<HTMLElement>('[data-help="range"]')!
    button.checkVisibility = () => false
    expect(findHelpTarget('range')).toBeNull()
    expect(heard).toHaveBeenCalledTimes(1)
  })
})
