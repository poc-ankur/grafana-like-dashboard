/**
 * Dashboard page — while the editor sheet is open, the page keeps clear of it,
 * so the panel being edited is never hidden behind the sheet. Children are
 * stubbed: this is about the page's own layout, not the views inside it.
 */

import { act, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { seedDashboards } from '../data/seed'
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { useUi } from '../../../app/uiStore'
import { useScope } from '../../../shared/scope/scopeStore'
import { useDashboard } from '../data/dashboardsStore'
import { DashboardPage } from './DashboardPage'

vi.mock('../../scope/pages/ScopeBar', () => ({ ScopeBar: ({ actions }: { actions?: import('react').ReactNode }) => <>{actions}</> }))
vi.mock('../../scope/useUrlSync', () => ({ useUrlSync: () => {} }))
vi.mock('../../../app/useDashViewUrlSync', () => ({ useDashViewUrlSync: () => {} }))
vi.mock('../../ai/pages/AskBar', () => ({ AskBar: () => <p>ask bar</p> }))
vi.mock('../../ai/pages/AssistantDock', () => ({
  AssistantDock: ({ overlay, covered }: { overlay: boolean; covered: boolean }) => <p>{`chat overlay=${overlay} covered=${covered}`}</p>,
}))
vi.mock('./PanelEditor', () => ({ PanelEditor: () => null }))
vi.mock('../views', () => ({
  DASH_VIEW_PAGES: { board: () => <p>the board</p>, orbit: () => null, ledger: () => null, topology: () => null },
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

describe('DashboardPage — room for the assistant', () => {
  // Loaded on first open; do that here so its load time is not under test.
  beforeAll(() => import('../../ai/pages/AssistantDock'))
  const realMatchMedia = window.matchMedia
  const narrowWindow = (narrow: boolean) => {
    window.matchMedia = ((query: string) => ({ matches: narrow, media: query, addEventListener: () => {}, removeEventListener: () => {} })) as unknown as typeof window.matchMedia
  }
  afterEach(() => {
    window.matchMedia = realMatchMedia
    act(() => useUi.getState().closeAssistant())
  })

  it('docks the chat beside the page and puts the ask bar away, so there is one place to type', async () => {
    narrowWindow(false)
    const { container } = render(<DashboardPage />)
    expect(screen.getByText('ask bar')).toBeInTheDocument()
    act(() => useUi.getState().openAssistant())
    expect(await screen.findByText('chat overlay=false covered=false')).toBeInTheDocument()
    expect(root(container)).toHaveClass('pr-[380px]')
    expect(root(container)).not.toHaveAttribute('inert')
    expect(screen.queryByText('ask bar')).not.toBeInTheDocument()

    // The editor uses the same side: the chat waits behind it.
    act(() => useDashboard.setState({ editingPanelId: 'p1' }))
    expect(screen.getByText('chat overlay=false covered=true')).toBeInTheDocument()
  })

  it('takes the panels off the page during the full view, so none asks for data unseen', async () => {
    narrowWindow(false)
    const { container } = render(<DashboardPage />)
    act(() => useUi.getState().openAssistant())
    const panels = () => container.querySelector('#dashboard')!.childElementCount
    expect(panels()).toBe(1)
    act(() => useUi.getState().setAssistantExpanded(true))
    expect(panels()).toBe(0)
    expect(root(container)).toHaveAttribute('inert')
    act(() => useUi.getState().setAssistantExpanded(false))
    expect(panels()).toBe(1)
    expect(root(container)).not.toHaveAttribute('inert')
    act(() => useUi.getState().setAssistantExpanded(true))
    act(() => useUi.getState().closeAssistant())
    expect(panels()).toBe(1)
  })

  it('covers the page on a narrow window, and takes the page out of reach', async () => {
    narrowWindow(true)
    const { container } = render(<DashboardPage />)
    act(() => useUi.getState().openAssistant())
    expect(await screen.findByText('chat overlay=true covered=false')).toBeInTheDocument()
    expect(root(container)).toHaveAttribute('inert')
    expect(root(container)).not.toHaveClass('pr-[380px]')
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

  it('ticks every 30 seconds while the board is idle', () => {
    render(<DashboardPage />)
    const afterMount = useScope.getState().tick

    act(() => void vi.advanceTimersByTime(30_000))
    act(() => void vi.advanceTimersByTime(30_000))

    expect(useScope.getState().tick).toBe(afterMount + 2)
  })

  it('skips a tick while queries are still outstanding, instead of cancelling them', () => {
    render(<DashboardPage />)
    const afterMount = useScope.getState().tick
    busy.count = 3

    act(() => void vi.advanceTimersByTime(30_000))
    act(() => void vi.advanceTimersByTime(30_000))
    expect(useScope.getState().tick).toBe(afterMount)

    busy.count = 0
    act(() => void vi.advanceTimersByTime(30_000))
    expect(useScope.getState().tick).toBe(afterMount + 1)
  })

  it('asks for nothing while the tab is hidden, and catches up on return', () => {
    const hidden = vi.spyOn(document, 'hidden', 'get').mockReturnValue(true)
    render(<DashboardPage />)
    const afterMount = useScope.getState().tick

    act(() => void vi.advanceTimersByTime(90_000))
    expect(useScope.getState().tick).toBe(afterMount)

    hidden.mockReturnValue(false)
    act(() => void document.dispatchEvent(new Event('visibilitychange')))
    expect(useScope.getState().tick).toBe(afterMount + 1)
  })

  it('does not tick at all while paused', () => {
    useScope.setState({ live: false })
    render(<DashboardPage />)
    const afterMount = useScope.getState().tick

    act(() => void vi.advanceTimersByTime(120_000))

    expect(useScope.getState().tick).toBe(afterMount)
  })
})

describe('DashboardPage — header', () => {
  const [overview] = seedDashboards()
  beforeEach(() => {
    useDashboard.setState({ dashboards: seedDashboards(), dashboard: overview!, activeId: overview!.id })
    useScope.setState({ fleetId: overview!.projectId!, deviceId: null })
  })
  afterEach(() => act(() => {
    useUi.getState().setPaletteOpen(false)
    useUi.getState().closeAssistant()
  }))

  it("shows the dashboard's description on the project it was built for", () => {
    render(<DashboardPage />)
    expect(screen.getByText(overview!.description!)).toBeInTheDocument()
  })

  it('says which project is really on show when it is another one', () => {
    render(<DashboardPage />)
    act(() => useScope.setState({ fleetId: 'haul-trk' }))
    expect(screen.queryByText(overview!.description!)).not.toBeInTheDocument()
    expect(screen.getByText(/^Built for .+\. Now showing Long-haul Trucks\.$/)).toBeInTheDocument()
  })

  it('opens the command list from a button, for those without a keyboard', async () => {
    render(<DashboardPage />)
    await userEvent.click(screen.getByRole('button', { name: 'Commands' }))
    expect(useUi.getState().paletteOpen).toBe(true)
  })

  it('has an icon-only Assistant toggle that keeps its name and says its state', async () => {
    render(<DashboardPage />)
    const toggle = screen.getByRole('button', { name: 'Assistant' })
    expect(toggle).toHaveAttribute('aria-expanded', 'false')
    await userEvent.click(toggle)
    expect(screen.getByRole('button', { name: 'Assistant' })).toHaveAttribute('aria-expanded', 'true')
  })
})
