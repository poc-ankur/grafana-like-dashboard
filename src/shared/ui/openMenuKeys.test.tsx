/** While a select's styled list is open its keys must not reach the dialog around it. */

import { fireEvent, render, screen } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import { Select } from './Select'

function setup(matches: (selector: string) => boolean) {
  const outer = vi.fn()
  render(
    <div onKeyDown={outer}>
      <Select aria-label="Field">
        <option>One</option>
      </Select>
    </div>,
  )
  const select = screen.getByRole('combobox', { name: 'Field' })
  select.matches = matches as typeof select.matches
  return { select, outer }
}

describe('keepOpenMenuKeys', () => {
  it.each(['Escape', 'Enter'])('keeps %s to the list while it is open', (key) => {
    const { select, outer } = setup((s) => s === ':open')
    fireEvent.keyDown(select, { key })
    expect(outer).not.toHaveBeenCalled()
  })

  it('lets the keys through once the list is closed', () => {
    const { select, outer } = setup(() => false)
    fireEvent.keyDown(select, { key: 'Escape' })
    expect(outer).toHaveBeenCalledTimes(1)
  })

  it('lets the keys through in a browser that does not know :open', () => {
    const { select, outer } = setup(() => {
      throw new SyntaxError('unknown pseudo-class')
    })
    fireEvent.keyDown(select, { key: 'Escape' })
    expect(outer).toHaveBeenCalledTimes(1)
  })
})
