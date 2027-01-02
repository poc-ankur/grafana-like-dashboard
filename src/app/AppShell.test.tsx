/** AppShell — the sidebar can be collapsed to its icon rail and expanded again,
 *  remembers the choice, and keeps every item's accessible name either way. */

import { act, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { AppShell } from './AppShell'
import { BOOT_FADE_MS } from './BootScreen'
import { useUi } from './uiStore'
import { useGuide } from './guideStore'
import { useCoach } from '../features/guide/data/coachStore'
import { unfoldFor } from '../shared/help/targets'
import { useDashboard } from '../features/dashboards/data/dashboardsStore'

// An account with nothing saved yet.
vi.mock('../shared/storage/workspace', async (importOriginal) => ({ ...(await importOriginal()), get: vi.fn(async () => undefined), set: vi.fn(async () => {}) }))

const realMatchMedia = window.matchMedia

// jsdom's window is exactly 1024px wide, which the narrow query matches, so each
// test states its width instead of inheriting one. Calling it again resizes.
let listeners = new Set<() => void>()
function setViewport(width: number) {
  window.matchMedia = ((query: string) => ({
    matches: width <= Number(/max-width: (\d+)px/.exec(query)?.[1] ?? -1),
    media: query,
    addEventListener: (_: string, fn: () => void) => listeners.add(fn),
    removeEventListener: (_: string, fn: () => void) => listeners.delete(fn),
  })) as unknown as typeof window.matchMedia
  listeners.forEach((fn) => fn())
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
  listeners = new Set()
  setViewport(1920)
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
    setViewport(800)
    const { container } = renderShell()
    expect(shell(container)).toHaveClass('is-rail')
    expect(screen.queryByRole('button', { name: /(Collapse|Expand) navigation/ })).not.toBeInTheDocument()
    expect(useUi.getState().sidebarCollapsed).toBe(false)
  })
})

describe('AppShell — on a phone', () => {
  // The boot screen keeps the shell out of reach; the drawer is not about it.
  const main = (container: HTMLElement) => container.querySelector('.main-column') as HTMLElement
  const menu = () => screen.getByRole('button', { name: 'Menu' })
  const isOpen = (container: HTMLElement) => container.querySelector('.nav-drawer')!.classList.contains('is-open')

  async function openDrawer() {
    setViewport(375)
    const view = renderShell()
    await userEvent.click(menu())
    expect(isOpen(view.container)).toBe(true)
    return view
  }

  beforeEach(() => {
    useGuide.setState({ helpOpen: false })
    useUi.setState({ paletteOpen: false, assistantOpen: false })
  })

  it('has a Menu button in place of the rail, and only on a phone', () => {
    setViewport(375)
    const { container } = renderShell()
    expect(shell(container)).not.toHaveClass('is-rail')
    expect(menu()).toHaveAttribute('aria-expanded', 'false')
    act(() => setViewport(640))
    expect(shell(container)).toHaveClass('is-rail')
    expect(screen.queryByRole('button', { name: 'Menu' })).not.toBeInTheDocument()
    expect(screen.queryByRole('dialog', { name: 'Menu' })).not.toBeInTheDocument()
  })

  it('opens as a dialog holding the navigation, takes focus, and puts the page out of reach', async () => {
    const { container } = await openDrawer()
    const dialog = screen.getByRole('dialog', { name: 'Menu' })
    expect(dialog).toHaveAttribute('aria-modal', 'true')
    expect(dialog).toContainElement(screen.getByRole('complementary', { name: 'Primary navigation' }))
    expect(screen.getByRole('button', { name: 'Close menu' })).toHaveFocus()
    expect(main(container)).toHaveAttribute('inert')
  })

  it('keeps Tab inside', async () => {
    await openDrawer()
    await userEvent.tab({ shift: true })
    expect(screen.getByRole('button', { name: 'Log out' })).toHaveFocus()
    await userEvent.tab()
    expect(screen.getByRole('button', { name: 'Close menu' })).toHaveFocus()
  })

  it.each([
    ['Escape', () => userEvent.keyboard('{Escape}')],
    ['its Close button', () => userEvent.click(screen.getByRole('button', { name: 'Close menu' }))],
    ['a press beside it', () => userEvent.click(screen.getByRole('dialog', { name: 'Menu' }))],
    ['picking a view', () => userEvent.click(screen.getByRole('button', { name: 'Orbit' }))],
    ['following a link', () => userEvent.click(screen.getByRole('link', { name: 'Dashboards' }))],
  ])('closes on %s and gives focus back to Menu', async (_, leave) => {
    const { container } = await openDrawer()
    await leave()
    expect(isOpen(container)).toBe(false)
    expect(main(container)).not.toHaveAttribute('inert')
    expect(menu()).toHaveFocus()
  })

  it('stays open while the theme is changed', async () => {
    const { container } = await openDrawer()
    await userEvent.click(screen.getByRole('button', { name: /^Switch to/ }))
    expect(isOpen(container)).toBe(true)
  })

  it('makes way for Help, which gives focus back to Menu', async () => {
    const { container } = await openDrawer()
    await userEvent.click(screen.getByRole('button', { name: 'Help' }))
    expect(isOpen(container)).toBe(false)
    expect(screen.getByRole('heading', { name: 'Help' })).toHaveFocus()
    await userEvent.keyboard('{Escape}')
    expect(menu()).toHaveFocus()
  })

  it('makes way for the command list and the next walkthrough step', async () => {
    const { container } = await openDrawer()
    act(() => useUi.getState().setPaletteOpen(true))
    expect(isOpen(container)).toBe(false)
    act(() => useUi.getState().setPaletteOpen(false))

    await userEvent.click(menu())
    act(() => useCoach.setState({ at: { queue: ['views'], lesson: 0, step: 1 } }))
    expect(isOpen(container)).toBe(false)
    act(() => useCoach.setState({ at: null }))
  })

  it('is closed after the window was wide for a while', async () => {
    const { container } = await openDrawer()
    act(() => setViewport(1280))
    act(() => setViewport(375))
    expect(isOpen(container)).toBe(false)
  })

  it('opens for whoever points at a control inside it', () => {
    setViewport(375)
    const { container } = renderShell()
    act(() => void unfoldFor('[data-help="views"]'))
    expect(isOpen(container)).toBe(true)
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
