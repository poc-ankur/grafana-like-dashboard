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

  // Below md the editor is a bottom sheet, so the panel being edited can stay
  // visible above it. The classes carry the layout (jsdom has no layout), so the
  // contract checked here is the mobile-first shape: full width along the bottom,
  // then a 360px side sheet from md up.
  describe('small screens', () => {
    it('is a bottom sheet by default and a 360px side sheet from md up', () => {
      render(<PanelEditor />)
      const dialog = screen.getByRole('dialog')

      for (const c of ['inset-x-0', 'bottom-0', 'h-[50svh]', 'rounded-t-[var(--radius-panel)]']) expect(dialog).toHaveClass(c)
      for (const c of ['md:right-0', 'md:top-0', 'md:w-[360px]', 'md:h-auto', 'md:inset-x-auto']) expect(dialog).toHaveClass(c)
    })

    it('grows to near full height and back, announcing its state', async () => {
      render(<PanelEditor />)
      const dialog = screen.getByRole('dialog')
      const toggle = screen.getByRole('button', { name: 'Expand editor' })
      expect(toggle).toHaveAttribute('aria-expanded', 'false')

      await userEvent.click(toggle)
      expect(dialog).toHaveClass('h-[92svh]')
      expect(screen.getByRole('button', { name: 'Shrink editor' })).toHaveAttribute('aria-expanded', 'true')

      await userEvent.click(screen.getByRole('button', { name: 'Shrink editor' }))
      expect(dialog).toHaveClass('h-[50svh]')
    })

    it('only offers the grow control on small screens', () => {
      render(<PanelEditor />)
      expect(screen.getByRole('button', { name: 'Expand editor' })).toHaveClass('md:hidden')
    })

    function frameAt(top: number) {
      const frame = document.createElement('div')
      frame.dataset.panelId = spec.id
      frame.getBoundingClientRect = () => ({ top }) as DOMRect
      document.body.append(frame)
      return frame
    }

    it('scrolls the panel into the part still showing above the sheet, on a small screen', () => {
      vi.spyOn(window, 'matchMedia').mockImplementation((q) => ({ matches: false, media: q }) as MediaQueryList)
      const scrollTo = vi.spyOn(window, 'scrollTo').mockImplementation(() => {})
      const frame = frameAt(900)

      render(<PanelEditor />)

      expect(scrollTo).toHaveBeenCalledOnce()
      expect(scrollTo.mock.calls[0]![0]).toMatchObject({ top: expect.any(Number) })
      expect((scrollTo.mock.calls[0]![0] as ScrollToOptions).top).toBeGreaterThan(0)
      frame.remove()
    })

    // Regression: the app scrolls inside its main column, not the window, so a
    // window.scrollTo left the panel exactly where it was, under the sheet.
    it('scrolls the container that actually scrolls, when the page scrolls inside one', () => {
      vi.spyOn(window, 'matchMedia').mockImplementation((q) => ({ matches: false, media: q }) as MediaQueryList)
      const windowScroll = vi.spyOn(window, 'scrollTo').mockImplementation(() => {})
      const container = document.createElement('div')
      container.style.overflowY = 'auto'
      container.scrollTop = 200
      container.getBoundingClientRect = () => ({ top: 50 }) as DOMRect
      const scrollTo = vi.fn()
      container.scrollTo = scrollTo as unknown as typeof container.scrollTo
      const frame = document.createElement('div')
      frame.dataset.panelId = spec.id
      frame.getBoundingClientRect = () => ({ top: 650 }) as DOMRect
      container.append(frame)
      document.body.append(container)

      render(<PanelEditor />)

      // 200 already scrolled + (650 - 50) distance to the panel, less the gap.
      expect(scrollTo).toHaveBeenCalledOnce()
      expect((scrollTo.mock.calls[0]![0] as ScrollToOptions).top).toBe(200 + 600 - 12)
      expect(windowScroll).not.toHaveBeenCalled()
      container.remove()
    })

    it('leaves the page alone at md and up, where the side sheet reserves its own room', () => {
      vi.spyOn(window, 'matchMedia').mockImplementation((q) => ({ matches: q.includes('min-width'), media: q }) as MediaQueryList)
      const scrollTo = vi.spyOn(window, 'scrollTo').mockImplementation(() => {})
      const frame = frameAt(900)

      render(<PanelEditor />)

      expect(scrollTo).not.toHaveBeenCalled()
      frame.remove()
    })
  })
})
