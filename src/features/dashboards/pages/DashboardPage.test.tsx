/**
 * Dashboard page — while the editor sheet is open, the page keeps clear of it,
 * so the panel being edited is never hidden behind the sheet. Children are
 * stubbed: this is about the page's own layout, not the views inside it.
 */

import { act, render } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { useScope } from '../../../shared/scope/scopeStore'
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
const busy = vi.hoisted(() => ({ count: 0 }))
vi.mock('../../../shared/query/queryClient', () => ({ busyQueryCount: () => busy.count }))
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
    // Below md the editor is a bottom sheet: room under the page to scroll the panel up.
    expect(root(container)).toHaveClass('max-md:pb-[92svh]')

    act(() => useDashboard.setState({ editingPanelId: null }))
    expect(root(container)).not.toHaveClass('md:pr-[360px]')
  })
})

// Regression: every live tick moves each panel's query window, aborting and
// re-queuing whatever is unanswered. On a slow machine the queries at the back
// of the line were cancelled before they got a turn, so some panels never loaded.
describe('DashboardPage — live ticker', () => {
  beforeEach(() => {
    vi.useFakeTimers()
    busy.count = 0
    useScope.setState({ live: true, tick: 0 })
  })
  afterEach(() => vi.useRealTimers())

  it('ticks every 5 seconds while the board is idle', () => {
    render(<DashboardPage />)
    const afterMount = useScope.getState().tick

    act(() => void vi.advanceTimersByTime(5000))
    act(() => void vi.advanceTimersByTime(5000))

    expect(useScope.getState().tick).toBe(afterMount + 2)
  })

  it('skips a tick while queries are still outstanding, instead of cancelling them', () => {
    render(<DashboardPage />)
    const afterMount = useScope.getState().tick
    busy.count = 3

    act(() => void vi.advanceTimersByTime(5000))
    act(() => void vi.advanceTimersByTime(5000))
    expect(useScope.getState().tick).toBe(afterMount)

    busy.count = 0
    act(() => void vi.advanceTimersByTime(5000))
    expect(useScope.getState().tick).toBe(afterMount + 1)
  })

  it('does not tick at all while paused', () => {
    useScope.setState({ live: false })
    render(<DashboardPage />)
    const afterMount = useScope.getState().tick

    act(() => void vi.advanceTimersByTime(20_000))

    expect(useScope.getState().tick).toBe(afterMount)
  })
})
