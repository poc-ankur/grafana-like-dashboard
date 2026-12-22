/**
 * SearchSelect — the type-to-filter combobox that replaces a 1,200-row native
 * select. It must find by any part of the text, never draw more than it is told
 * to, be fully keyboard-operable, and keep its name and state announced.
 */

import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { useState } from 'react'
import { describe, expect, it, vi } from 'vitest'
import { SearchSelect, type SearchOption } from './SearchSelect'

const DEVICES: SearchOption[] = Array.from({ length: 300 }, (_, i) => {
  const n = String(i + 1).padStart(4, '0')
  return { value: `DEV-${n}`, label: i % 50 === 0 ? `DEV-${n} · stale` : `DEV-${n}` }
})

function Harness({ initial = null as string | null, onChange = vi.fn(), maxResults }: { initial?: string | null; onChange?: (v: string | null) => void; maxResults?: number }) {
  const [value, setValue] = useState<string | null>(initial)
  return (
    <SearchSelect
      id="device"
      label="Device"
      options={DEVICES}
      value={value}
      clearLabel="All devices (fleet scope)"
      maxResults={maxResults}
      onChange={(v) => {
        onChange(v)
        setValue(v)
      }}
    />
  )
}

const input = () => screen.getByRole('combobox', { name: 'Device' })
const options = () => screen.queryAllByRole('option')

describe('SearchSelect', () => {
  it('is a named combobox showing the current choice, with its list closed', () => {
    render(<Harness initial="DEV-0007" />)
    expect(input()).toHaveValue('DEV-0007')
    expect(input()).toHaveAttribute('aria-expanded', 'false')
    expect(options()).toHaveLength(0)
  })

  it('shows "none" as its clear label when nothing is selected', () => {
    render(<Harness />)
    expect(input()).toHaveValue('All devices (fleet scope)')
  })

  it('opens on focus with the clear entry first, and draws no more than maxResults rows', async () => {
    render(<Harness maxResults={20} />)
    await userEvent.click(input())

    expect(input()).toHaveAttribute('aria-expanded', 'true')
    expect(options()).toHaveLength(21) // the clear entry plus 20
    expect(options()[0]).toHaveTextContent('All devices (fleet scope)')
    expect(screen.getByRole('status')).toHaveTextContent('Showing 20 of 300. Keep typing to narrow.')
  })

  it('finds a device by any part of its text, not just the start', async () => {
    render(<Harness />)
    await userEvent.click(input())
    await userEvent.keyboard('0146')

    expect(options().map((o) => o.textContent)).toEqual(['DEV-0146'])
    expect(screen.getByRole('status')).toHaveTextContent('1 match')
  })

  it('matches the status text too, so "stale" lists the silent devices', async () => {
    render(<Harness />)
    await userEvent.click(input())
    await userEvent.keyboard('stale')

    expect(options().length).toBe(6) // every 50th of 300
    for (const o of options()) expect(o).toHaveTextContent('stale')
  })

  it('says so when nothing matches, and offers no rows', async () => {
    render(<Harness />)
    await userEvent.click(input())
    await userEvent.keyboard('zzz')

    expect(options()).toHaveLength(0)
    expect(screen.getByRole('status')).toHaveTextContent('No match for “zzz”')
  })

  it('picks the highlighted row with the arrow keys and Enter, then closes', async () => {
    const onChange = vi.fn()
    render(<Harness onChange={onChange} />)
    await userEvent.click(input())
    await userEvent.keyboard('{ArrowDown}{ArrowDown}{Enter}') // clear, 0001, 0002

    expect(onChange).toHaveBeenCalledWith('DEV-0002')
    expect(input()).toHaveValue('DEV-0002')
    expect(input()).toHaveAttribute('aria-expanded', 'false')
  })

  it('points at the active row with aria-activedescendant while focus stays in the input', async () => {
    render(<Harness />)
    await userEvent.click(input())
    await userEvent.keyboard('{ArrowDown}')

    const active = options()[1]!
    expect(input()).toHaveAttribute('aria-activedescendant', active.id)
    expect(input()).toHaveFocus()
  })

  it('picks a row by clicking it', async () => {
    const onChange = vi.fn()
    render(<Harness onChange={onChange} />)
    await userEvent.click(input())
    await userEvent.keyboard('0042')
    await userEvent.click(screen.getByRole('option', { name: 'DEV-0042' }))

    expect(onChange).toHaveBeenCalledWith('DEV-0042')
  })

  it('clears the selection from its first entry, reporting null', async () => {
    const onChange = vi.fn()
    render(<Harness initial="DEV-0007" onChange={onChange} />)
    await userEvent.click(input())
    await userEvent.click(screen.getByRole('option', { name: 'All devices (fleet scope)' }))

    expect(onChange).toHaveBeenCalledWith(null)
    expect(input()).toHaveValue('All devices (fleet scope)')
  })

  it('marks the current choice as selected, and only that one', async () => {
    render(<Harness initial="DEV-0003" />)
    await userEvent.click(input())

    const selected = screen.getAllByRole('option', { selected: true })
    expect(selected).toHaveLength(1)
    expect(selected[0]).toHaveTextContent('DEV-0003')
  })

  it('Escape closes the list and puts the original text back without changing anything', async () => {
    const onChange = vi.fn()
    render(<Harness initial="DEV-0007" onChange={onChange} />)
    await userEvent.click(input())
    await userEvent.keyboard('9999')
    await userEvent.keyboard('{Escape}')

    expect(options()).toHaveLength(0)
    expect(input()).toHaveValue('DEV-0007')
    expect(onChange).not.toHaveBeenCalled()
  })

  it('closes when focus leaves, without picking', async () => {
    const onChange = vi.fn()
    render(
      <>
        <Harness onChange={onChange} />
        <button type="button">elsewhere</button>
      </>,
    )
    await userEvent.click(input())
    await userEvent.keyboard('0042')
    await userEvent.click(screen.getByRole('button', { name: 'elsewhere' }))

    expect(options()).toHaveLength(0)
    expect(onChange).not.toHaveBeenCalled()
  })

  it('lets Enter through when the list is closed, so a surrounding form still submits', async () => {
    const onSubmit = vi.fn((e: { preventDefault: () => void }) => e.preventDefault())
    render(
      <form onSubmit={onSubmit}>
        <Harness />
        <button type="submit">go</button>
      </form>,
    )
    input().focus()
    await userEvent.keyboard('{Escape}')
    await userEvent.keyboard('{Enter}')

    expect(onSubmit).toHaveBeenCalled()
  })

  it('lists its rows as a labelled listbox', async () => {
    render(<Harness />)
    await userEvent.click(input())
    expect(within(screen.getByRole('listbox', { name: 'Device' })).getAllByRole('option').length).toBeGreaterThan(0)
  })
})
