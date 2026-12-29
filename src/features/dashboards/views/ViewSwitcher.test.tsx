/** ViewSwitcher — four buttons, exactly one pressed at a time, clicking one calls setDashView. */

import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom'
import { beforeEach, describe, expect, it } from 'vitest'
import { useUi } from '../../../app/uiStore'
import { ViewSwitcher } from './ViewSwitcher'

beforeEach(() => {
  useUi.setState({ dashView: 'board' })
})

function Address() {
  const { pathname, search } = useLocation()
  return <p data-testid="address">{pathname + search}</p>
}

function renderAt(path = '/dashboards') {
  return render(
    <MemoryRouter initialEntries={[path]}>
      <ViewSwitcher />
      <Routes>
        <Route path="*" element={<Address />} />
      </Routes>
    </MemoryRouter>,
  )
}

describe('ViewSwitcher', () => {
  it('renders one button per view, with only the active one pressed', () => {
    renderAt()
    const group = screen.getByRole('group', { name: 'Dashboard view' })
    for (const label of ['Orbit', 'Ledger', 'Topology', 'Board']) {
      expect(screen.getByRole('button', { name: label })).toBeVisible()
    }
    expect(group).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Board' })).toHaveAttribute('aria-pressed', 'true')
    expect(screen.getByRole('button', { name: 'Orbit' })).toHaveAttribute('aria-pressed', 'false')
  })

  it('clicking a view switches the active one', async () => {
    renderAt()
    await userEvent.click(screen.getByRole('button', { name: 'Orbit' }))
    expect(useUi.getState().dashView).toBe('orbit')
    expect(screen.getByRole('button', { name: 'Orbit' })).toHaveAttribute('aria-pressed', 'true')
    expect(screen.getByRole('button', { name: 'Board' })).toHaveAttribute('aria-pressed', 'false')
  })

  it("brings the dashboard back from behind the assistant's full view", async () => {
    useUi.setState({ assistantOpen: true, assistantExpanded: true })
    renderAt()
    await userEvent.click(screen.getByRole('button', { name: 'Ledger' }))
    expect(useUi.getState()).toMatchObject({ dashView: 'ledger', assistantOpen: true, assistantExpanded: false })
  })

  it('marks only the selected view as current and styles it as selected', () => {
    renderAt()
    const board = screen.getByRole('button', { name: 'Board' })
    const orbit = screen.getByRole('button', { name: 'Orbit' })
    expect(board).toHaveAttribute('aria-current', 'true')
    expect(board).toHaveClass('dash-view-link-active')
    expect(orbit).not.toHaveAttribute('aria-current')
    expect(orbit).not.toHaveClass('dash-view-link-active')
  })

  it("scopes each entry to its own view so the marker takes that view's accent", () => {
    renderAt()
    for (const view of ['orbit', 'ledger', 'topology', 'board']) {
      expect(screen.getByRole('button', { name: new RegExp(view, 'i') })).toHaveAttribute('data-dash-view', view)
    }
  })
})

describe('ViewSwitcher — what each view is for', () => {
  it('describes each view without changing its name', () => {
    renderAt()
    expect(screen.getByRole('button', { name: 'Orbit' })).toHaveAccessibleDescription('Is the fleet healthy?')
    expect(screen.getByRole('button', { name: 'Topology' })).toHaveAccessibleDescription('Which group is it?')
    expect(screen.getByText('What is near a limit?')).toBeVisible()
  })
})

describe('ViewSwitcher — from another page', () => {
  // Regression: the view changed, but the page stayed where it was.
  it.each(['/users', '/account/password', '/nowhere'])('opens the dashboard from %s', async (path) => {
    renderAt(path)
    await userEvent.click(screen.getByRole('button', { name: 'Orbit' }))
    expect(screen.getByTestId('address')).toHaveTextContent(/^\/dashboards$/)
    expect(useUi.getState().dashView).toBe('orbit')
  })

  it('opens it for the view already selected too', async () => {
    renderAt('/users')
    await userEvent.click(screen.getByRole('button', { name: 'Board' }))
    expect(screen.getByTestId('address')).toHaveTextContent(/^\/dashboards$/)
  })

  it('keeps the address, with its filters, when already on the dashboard', async () => {
    renderAt('/dashboards?range=24h')
    await userEvent.click(screen.getByRole('button', { name: 'Ledger' }))
    expect(screen.getByTestId('address')).toHaveTextContent('/dashboards?range=24h')
  })
})
