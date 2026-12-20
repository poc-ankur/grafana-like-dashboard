/** AppShell — the sidebar can be collapsed to its icon rail and expanded again,
 *  remembers the choice, and keeps every item's accessible name either way. */

import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { AppShell } from './AppShell'
import { useUi } from './uiStore'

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
