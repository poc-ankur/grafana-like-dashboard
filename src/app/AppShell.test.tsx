/** AppShell — the sidebar can be collapsed to its icon rail and expanded again,
 *  remembers the choice, and keeps every item's accessible name either way. */

import { act, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { AppShell } from './AppShell'
import { BOOT_FADE_MS } from './BootScreen'
import { useUi } from './uiStore'
import { useDashboard } from '../features/dashboards/data/dashboardsStore'

// An account with nothing saved yet.
vi.mock('../shared/storage/workspace', async (importOriginal) => ({ ...(await importOriginal()), get: vi.fn(async () => undefined), set: vi.fn(async () => {}) }))

const realMatchMedia = window.matchMedia

// jsdom's window is exactly 1024px wide, which the narrow query matches, so each
// test states its viewport instead of inheriting one.
function setViewport(narrow: boolean) {
  window.matchMedia = ((query: string) => ({
    matches: narrow,
    media: query,
    addEventListener: () => {},
    removeEventListener: () => {},
  })) as unknown as typeof window.matchMedia
}

function renderShell() {
  return render(
    <MemoryRouter>
      <AppShell />
    </MemoryRouter>,
  )
}

const shell = (container: HTMLElement) => container.querySelector('.app-shell') as HTMLElement

beforeEach(() => {
  localStorage.clear()
  setViewport(false)
  useUi.setState({ sidebarCollapsed: false })
})

afterEach(() => {
  window.matchMedia = realMatchMedia
})

describe('AppShell — collapsible navigation', () => {
  it('starts expanded, with a control that offers to collapse it', () => {
    const { container } = renderShell()
    expect(shell(container)).not.toHaveClass('is-rail')
    expect(screen.getByRole('button', { name: 'Collapse navigation' })).toBeInTheDocument()
  })

  it('collapses to the icon rail and expands again, the control renaming itself each time', async () => {
    const { container } = renderShell()

    await userEvent.click(screen.getByRole('button', { name: 'Collapse navigation' }))
    expect(shell(container)).toHaveClass('is-rail')
    expect(useUi.getState().sidebarCollapsed).toBe(true)

    await userEvent.click(screen.getByRole('button', { name: 'Expand navigation' }))
    expect(shell(container)).not.toHaveClass('is-rail')
    expect(screen.getByRole('button', { name: 'Collapse navigation' })).toBeInTheDocument()
  })

  it('keeps every nav item reachable by its name while collapsed', async () => {
    renderShell()
    await userEvent.click(screen.getByRole('button', { name: 'Collapse navigation' }))
    const sidebar = screen.getByRole('complementary', { name: 'Primary navigation' })
    expect(sidebar).toContainElement(screen.getByRole('link', { name: 'Dashboards' }))
    for (const name of ['Orbit', 'Ledger', 'Topology', 'Board', 'Log out']) {
      expect(screen.getByRole('button', { name })).toBeInTheDocument()
    }
  })

  it('opens already collapsed when that was the saved choice', () => {
    useUi.setState({ sidebarCollapsed: true })
    const { container } = renderShell()
    expect(shell(container)).toHaveClass('is-rail')
    expect(screen.getByRole('button', { name: 'Expand navigation' })).toBeInTheDocument()
  })

  // Tablet width is a rail regardless of the preference, and there is no room
  // to expand it — so the control is absent rather than doing nothing.
  it('is a rail on a narrow viewport without a toggle, and leaves the saved preference alone', () => {
    setViewport(true)
    const { container } = renderShell()
    expect(shell(container)).toHaveClass('is-rail')
    expect(screen.queryByRole('button', { name: /(Collapse|Expand) navigation/ })).not.toBeInTheDocument()
    expect(useUi.getState().sidebarCollapsed).toBe(false)
  })
})

describe('AppShell — beside the assistant', () => {
  it('makes room for the docked chat on a mid-size screen, and gives the navigation back after', () => {
    window.matchMedia = ((query: string) => ({ matches: query.includes('1599'), media: query, addEventListener: () => {}, removeEventListener: () => {} })) as unknown as typeof window.matchMedia
    const { container } = renderShell()
    expect(shell(container)).not.toHaveClass('is-rail')
    act(() => useUi.getState().openAssistant())
    expect(shell(container)).toHaveClass('is-rail')
    expect(useUi.getState().sidebarCollapsed).toBe(false)
    act(() => useUi.getState().closeAssistant())
    expect(shell(container)).not.toHaveClass('is-rail')
  })
})

// The boot screen covers the shell while the saved dashboard is restored, for at
// least a beat so a fast load does not read as a flash.
describe('AppShell — boot screen', () => {
  beforeEach(() => {
    vi.useFakeTimers({ shouldAdvanceTime: true })
    useDashboard.setState({ hydrated: false })
  })
  afterEach(() => {
    vi.useRealTimers()
  })

  const boot = () => screen.queryByRole('status', { name: 'Loading BytePrism' })

  it('is up on arrival, says what it is waiting for, and keeps the shell out of reach beneath it', () => {
    useDashboard.setState({ hydrate: () => new Promise<void>(() => {}) })
    const { container } = renderShell()
    expect(boot()).toBeInTheDocument()
    expect(boot()).toHaveTextContent('Restoring your saved dashboard…')
    expect(shell(container)).toHaveAttribute('inert')
  })

  it('stays while the dashboard is still being restored, however long that takes', async () => {
    useDashboard.setState({ hydrate: () => new Promise<void>(() => {}) })
    renderShell()
    await act(async () => {
      await vi.advanceTimersByTimeAsync(10_000)
    })
    expect(boot()).toBeInTheDocument()
  })

  it('stays for its minimum beat even when the dashboard is ready at once, then leaves and frees the shell', async () => {
    useDashboard.setState({ hydrate: async () => useDashboard.setState({ hydrated: true }) })
    const { container } = renderShell()
    await act(async () => {
      await vi.advanceTimersByTimeAsync(500)
    })
    expect(boot()).toBeInTheDocument()
    expect(shell(container)).toHaveAttribute('inert')

    // Past the minimum beat the screen starts to leave; the fade is a second
    // timer, only scheduled once React has re-rendered, hence two advances.
    await act(async () => {
      await vi.advanceTimersByTimeAsync(1000)
    })
    expect(boot()).toBeInTheDocument()
    expect(document.querySelector('.boot-screen')).toHaveClass('boot-screen-leaving')
    await act(async () => {
      await vi.advanceTimersByTimeAsync(BOOT_FADE_MS + 50)
    })
    expect(boot()).not.toBeInTheDocument()
    expect(shell(container)).not.toHaveAttribute('inert')
  })

  it('restores the dashboard itself, once, so it works on any route and not only the dashboard page', () => {
    const hydrate = vi.fn(async () => {})
    useDashboard.setState({ hydrate })
    renderShell()
    expect(hydrate).toHaveBeenCalledTimes(1)
  })
})

describe('AppShell — saved dashboards that cannot be read', () => {
  it('says so and offers a retry, instead of showing a starter board', async () => {
    const hydrate = useDashboard.getState().hydrate
    useDashboard.setState({ loadFailed: true, hydrate: async () => {} })
    renderShell()
    expect(screen.getByRole('alert')).toHaveTextContent('did not return your saved dashboards')
    expect(screen.queryByRole('complementary', { name: 'Primary navigation' })).not.toBeInTheDocument()
    useDashboard.setState({ loadFailed: false, hydrate })
  })
})
