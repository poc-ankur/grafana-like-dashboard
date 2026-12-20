/** Select — a real <select> (role, label, change events) in the product's own skin. */

import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import { Select } from './Select'

describe('Select', () => {
  it('is a labelled combobox that reports the chosen option', async () => {
    const onChange = vi.fn()
    render(
      <>
        <label htmlFor="r">Region</label>
        <Select id="r" defaultValue="" onChange={(e) => onChange(e.target.value)}>
          <option value="">All regions</option>
          <option value="Delhi NCR">Delhi NCR</option>
        </Select>
      </>,
    )

    await userEvent.selectOptions(screen.getByRole('combobox', { name: 'Region' }), 'Delhi NCR')
    expect(onChange).toHaveBeenCalledWith('Delhi NCR')
  })

  it('draws its own chevron, hidden from assistive tech', () => {
    const { container } = render(
      <Select aria-label="Fleet">
        <option>One</option>
      </Select>,
    )
    expect(container.querySelector('i')).toHaveAttribute('aria-hidden', 'true')
  })

  it('passes disabled through so the control cannot be changed', () => {
    render(
      <Select aria-label="Fleet" disabled>
        <option>One</option>
      </Select>,
    )
    expect(screen.getByRole('combobox', { name: 'Fleet' })).toBeDisabled()
  })
})
