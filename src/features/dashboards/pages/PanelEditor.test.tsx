/**
 * Panel editor — the sheet layout. With the chart picker open the form can be
 * taller than the window; what must hold is that the actions stay reachable and
 * that only the fields between header and footer scroll, so the sheet never
 * grows a second scroll area that competes with the page's.
 */

import { act, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { makePanelSpec } from '../../../test/factories'
import { useDashboard } from '../data/dashboardsStore'
import { PanelEditor } from './PanelEditor'

// Edits persist through idb-keyval; jsdom has no IndexedDB.
vi.mock('idb-keyval', () => ({ get: vi.fn().mockResolvedValue(undefined), set: vi.fn().mockResolvedValue(undefined), del: vi.fn().mockResolvedValue(undefined) }))

const spec = makePanelSpec()

beforeEach(() => {
  const { dashboard } = useDashboard.getState()
  useDashboard.setState({ dashboard: { ...dashboard, panels: [spec] }, editingPanelId: spec.id, hydrated: true })
})

describe('PanelEditor layout', () => {
  it('keeps Done and Cancel outside the scrolling fields', () => {
    render(<PanelEditor />)
    const dialog = screen.getByRole('dialog', { name: `Edit ${spec.title}` })
    const scroller = screen.getByLabelText('Title').closest('.overflow-y-auto') as HTMLElement

    // The sheet itself does not scroll; the fields region does, and contains its scroll.
    expect(dialog).not.toHaveClass('overflow-y-auto')
    expect(scroller).toHaveClass('overscroll-contain')
    expect(scroller).toContainElement(screen.getByLabelText('Title'))
    expect(scroller).not.toContainElement(screen.getByRole('button', { name: 'Done' }))
    expect(scroller).not.toContainElement(screen.getByRole('button', { name: 'Cancel' }))
    expect(scroller).not.toContainElement(screen.getByRole('button', { name: 'Close editor' }))
  })

  it('swaps the chart type through the picker and applies it to the panel', async () => {
    render(<PanelEditor />)
    await userEvent.click(screen.getByRole('button', { name: /^Visualization/ }))
    await userEvent.click(screen.getByRole('radio', { name: 'Heatmap' }))

    expect(useDashboard.getState().dashboard.panels[0]?.viz).toBe('heatmap')
  })

  it('Done closes the editor', async () => {
    render(<PanelEditor />)
    await userEvent.click(screen.getByRole('button', { name: 'Done' }))
    expect(useDashboard.getState().editingPanelId).toBeNull()
  })

  // Regression: the editor is one component reused across panels, so the
  // picker's open group used to carry over from the last panel. It then showed
  // "Gauge" in the summary beside an expanded group that did not contain Gauge,
  // with nothing selected: two parts of one control disagreeing.
  it('shows the new panel\'s own type, selected, when the editor moves to another panel', async () => {
    const other = makePanelSpec({ title: 'Speed dial', viz: 'gauge' })
    const { dashboard } = useDashboard.getState()
    useDashboard.setState({ dashboard: { ...dashboard, panels: [spec, other] } })

    render(<PanelEditor />)
    await userEvent.click(screen.getByRole('button', { name: /^Visualization/ }))
    // Browse to a group that is not the current panel's.
    await userEvent.click(screen.getByRole('button', { name: /Compare/ }))

    act(() => useDashboard.setState({ editingPanelId: other.id }))

    expect(screen.getByRole('button', { name: /^Visualization/ })).toHaveAccessibleName('Visualization Gauge')
    // A new panel starts with the picker closed; opened, it holds the selection.
    expect(screen.queryAllByRole('radio')).toHaveLength(0)
    await userEvent.click(screen.getByRole('button', { name: /^Visualization/ }))
    expect(screen.getByRole('radio', { name: 'Gauge' })).toBeChecked()
  })
})
