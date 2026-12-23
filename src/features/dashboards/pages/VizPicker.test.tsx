/**
 * Visualization picker — grouped by purpose, every type reachable, one choice
 * at a time, and compact until opened.
 */

import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { useState } from 'react'
import { describe, expect, it, vi } from 'vitest'
import { VIZ_GROUPS, VIZ_IDS, VIZ_LABELS } from '../../../shared/charts/registry'
import type { VizType } from '../domain/panelSpec'
import { VizPicker } from './VizPicker'

function Harness({ initial = 'timeseries' as VizType, onChange = vi.fn() }) {
  const [value, setValue] = useState<VizType>(initial)
  return (
    <VizPicker
      value={value}
      onChange={(v) => {
        onChange(v)
        setValue(v)
      }}
    />
  )
}

const toggle = () => screen.getByRole('button', { name: /Visualization/ })

describe('VizPicker', () => {
  it('is collapsed to the current type until opened', async () => {
    render(<Harness initial="gauge" />)
    expect(toggle()).toHaveAccessibleName('Visualization Gauge')
    expect(toggle()).toHaveAttribute('aria-expanded', 'false')
    expect(screen.queryAllByRole('radio')).toHaveLength(0)

    await userEvent.click(toggle())
    expect(toggle()).toHaveAttribute('aria-expanded', 'true')
  })

  // The point of the accordion: 19 tiles at once made the editor sheet taller
  // than the window, so it grew a scrollbar beside the page's.
  it('expands only the group holding the current type, so the sheet stays short', async () => {
    render(<Harness initial="gauge" />)
    await userEvent.click(toggle())

    const radios = screen.getAllByRole('radio')
    expect(radios.map((r) => (r as HTMLInputElement).value)).toEqual(['stat', 'gauge'])
    expect(screen.getByRole('button', { name: /Current value/ })).toHaveAttribute('aria-expanded', 'true')
    expect(screen.getByRole('button', { name: /Compare/ })).toHaveAttribute('aria-expanded', 'false')
  })

  it('lists every group heading, in order, and every type is reachable by opening its group', async () => {
    render(<Harness />)
    await userEvent.click(toggle())

    const headings = VIZ_GROUPS.map((g) => screen.getByRole('button', { name: new RegExp(g.label) }))
    expect(headings).toHaveLength(VIZ_GROUPS.length)

    const seen: string[] = []
    for (const [i, def] of VIZ_GROUPS.entries()) {
      await userEvent.click(headings[i]!)
      const group = within(screen.getByRole('group', { name: new RegExp(def.label) }))
      seen.push(...group.getAllByRole('radio').map((r) => (r as HTMLInputElement).value))
    }
    expect(seen).toEqual(VIZ_GROUPS.flatMap((g) => g.types))
    expect(seen.sort()).toEqual([...VIZ_IDS].sort())
  })

  it('marks only the current type as selected', async () => {
    render(<Harness initial="donut" />)
    await userEvent.click(toggle())
    expect(screen.getAllByRole('radio', { checked: true })).toHaveLength(1)
    expect(screen.getByRole('radio', { name: VIZ_LABELS.donut })).toBeChecked()
  })

  it('reports a pick from another group and moves the selection and summary to it', async () => {
    const onChange = vi.fn()
    render(<Harness onChange={onChange} />)
    await userEvent.click(toggle())

    expect(screen.queryByRole('radio', { name: 'Gauge' })).not.toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: /Current value/ }))
    await userEvent.click(screen.getByRole('radio', { name: 'Gauge' }))

    expect(onChange).toHaveBeenCalledWith('gauge')
    expect(screen.getByRole('radio', { name: 'Gauge' })).toBeChecked()
    expect(toggle()).toHaveAccessibleName('Visualization Gauge')
  })

  it('moves between types in a group with the arrow keys', async () => {
    const onChange = vi.fn()
    render(<Harness initial="timeseries" onChange={onChange} />)
    await userEvent.click(toggle())
    screen.getByRole('radio', { name: 'Line chart' }).focus()

    await userEvent.keyboard('{ArrowRight}')
    expect(onChange).toHaveBeenLastCalledWith('heatmap')
  })

  it('closes again from the toggle', async () => {
    render(<Harness />)
    await userEvent.click(toggle())
    await userEvent.click(toggle())
    expect(screen.queryAllByRole('radio')).toHaveLength(0)
  })

  // The summary and the expanded group must never disagree: a group opened by
  // hand only holds while the type it was opened under is current.
  it('follows the type to its own group when it changes from outside', async () => {
    const { rerender } = render(<VizPicker value="timeseries" onChange={vi.fn()} />)
    await userEvent.click(toggle())
    await userEvent.click(screen.getByRole('button', { name: /Compare/ }))
    expect(screen.getByRole('button', { name: /Compare/ })).toHaveAttribute('aria-expanded', 'true')

    rerender(<VizPicker value="gauge" onChange={vi.fn()} />)

    expect(screen.getByRole('button', { name: /Current value/ })).toHaveAttribute('aria-expanded', 'true')
    expect(screen.getByRole('button', { name: /Compare/ })).toHaveAttribute('aria-expanded', 'false')
    expect(screen.getByRole('radio', { name: 'Gauge' })).toBeChecked()
  })
})
