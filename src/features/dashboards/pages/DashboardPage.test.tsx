/**
 * Dashboard page — while the editor sheet is open, the page keeps clear of it,
 * so the panel being edited is never hidden behind the sheet. Children are
 * stubbed: this is about the page's own layout, not the views inside it.
 */

import { act, render } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { useDashboard } from '../data/dashboardsStore'
import { DashboardPage } from './DashboardPage'

vi.mock('../../scope/pages/ScopeBar', () => ({ ScopeBar: () => null }))
vi.mock('../../scope/useUrlSync', () => ({ useUrlSync: () => {} }))
vi.mock('../../../app/useDashViewUrlSync', () => ({ useDashViewUrlSync: () => {} }))
vi.mock('../../ai/pages/AskBar', () => ({ AskBar: () => null }))
vi.mock('./PanelEditor', () => ({ PanelEditor: () => null }))
vi.mock('../views', () => ({
  DASH_VIEW_PAGES: { board: () => null, orbit: () => null, ledger: () => null, topology: () => null },
}))
vi.mock('../../../shared/perf', () => ({ snapshot: () => null, startMeasuring: () => () => {} }))

const root = (c: HTMLElement) => c.querySelector('[data-dash-view]') as HTMLElement

beforeEach(() => {
  useDashboard.setState({ hydrated: true, editingPanelId: null })
})

describe('DashboardPage — room for the editor sheet', () => {
  it('uses the full width when nothing is being edited', () => {
    const { container } = render(<DashboardPage />)
    expect(root(container).className).not.toContain('md:pr-[360px]')
  })

  it('reserves the sheet\'s width on the right while a panel is being edited, and gives it back', () => {
    const { container } = render(<DashboardPage />)

    act(() => useDashboard.setState({ editingPanelId: 'p1' }))
    expect(root(container)).toHaveClass('md:pr-[360px]')

    act(() => useDashboard.setState({ editingPanelId: null }))
    expect(root(container)).not.toHaveClass('md:pr-[360px]')
  })
})
