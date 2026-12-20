/** ThemeToggle — names the theme you will get, flips it, and is in the shell's sidebar. */

import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import { beforeEach, describe, expect, it } from 'vitest'
import { AppShell } from './AppShell'
import { ThemeToggle } from './ThemeToggle'
import { useUi } from './uiStore'
import { ScopeBar } from '../features/scope/pages/ScopeBar'

beforeEach(() => {
  useUi.setState({ theme: 'light' })
})

describe('ThemeToggle', () => {
  it('offers the opposite theme, and flips on click', async () => {
    render(<ThemeToggle />)
    await userEvent.click(screen.getByRole('button', { name: 'Switch to dark theme' }))
    expect(useUi.getState().theme).toBe('dark')
    expect(screen.getByRole('button', { name: 'Switch to light theme' })).toBeInTheDocument()
  })

  it('is in the shell sidebar, shared by every Dashboards view', () => {
    render(
      <MemoryRouter>
        <AppShell />
      </MemoryRouter>,
    )
    const sidebar = screen.getByRole('complementary', { name: 'Primary navigation' })
    expect(sidebar).toContainElement(screen.getByRole('button', { name: 'Switch to dark theme' }))
  })

  it('is no longer duplicated in the dashboard scope bar', () => {
    render(<ScopeBar />)
    expect(screen.queryByRole('button', { name: /Switch to (dark|light) theme/ })).not.toBeInTheDocument()
  })
})
