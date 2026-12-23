/**
 * The error pages — what a visitor sees for an unknown URL or a crashed screen.
 * They must say what happened, show the address that was not found, and always
 * leave a way out.
 */

import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { ErrorBoundary } from './ErrorBoundary'
import { NotFoundPage } from './NotFoundPage'

afterEach(() => vi.restoreAllMocks())

function renderAt(path: string) {
  return render(
    <MemoryRouter initialEntries={[path]}>
      <Routes>
        <Route path="/dashboards" element={<p>Dashboards home</p>} />
        <Route path="*" element={<NotFoundPage />} />
      </Routes>
    </MemoryRouter>,
  )
}

describe('NotFoundPage', () => {
  it('says the page is not here, under one h1, and names the address that was asked for', () => {
    renderAt('/ledger/oops')
    expect(screen.getByRole('heading', { level: 1, name: 'This page stopped reporting.' })).toBeInTheDocument()
    expect(screen.getByText('Error 404')).toBeInTheDocument()
    expect(screen.getByText('/ledger/oops')).toBeInTheDocument()
  })

  it('reports the missing page as stale, never as live', () => {
    renderAt('/nope')
    expect(screen.getByText('stale · no signal')).toBeInTheDocument()
    expect(screen.getByText('never')).toBeInTheDocument()
  })

  it('renders an address as text, not markup', () => {
    renderAt('/%3Cimg%20src=x%20onerror=alert(1)%3E')
    expect(document.querySelector('img')).toBeNull()
  })

  it('leads back to the dashboards without a reload', async () => {
    renderAt('/nope')
    await userEvent.click(screen.getByRole('link', { name: 'Back to dashboards' }))
    expect(screen.getByText('Dashboards home')).toBeInTheDocument()
  })

  it('offers Go back, which steps the browser history back', async () => {
    const back = vi.spyOn(window.history, 'back').mockImplementation(() => {})
    renderAt('/nope')
    await userEvent.click(screen.getByRole('button', { name: 'Go back' }))
    expect(back).toHaveBeenCalledOnce()
  })
})

function Boom(): never {
  throw new Error('kaboom')
}

describe('ErrorBoundary', () => {
  it('renders its children when nothing fails', () => {
    render(
      <ErrorBoundary>
        <p>all good</p>
      </ErrorBoundary>,
    )
    expect(screen.getByText('all good')).toBeInTheDocument()
  })

  it('shows the error page, with a way out, instead of a blank screen when a child crashes', () => {
    vi.spyOn(console, 'error').mockImplementation(() => {})
    render(
      <ErrorBoundary>
        <Boom />
      </ErrorBoundary>,
    )
    expect(screen.getByRole('heading', { level: 1, name: 'We lost signal on this one.' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Reload' })).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Back to dashboards' })).toHaveAttribute('href', '/dashboards')
  })

  it('does not put the error message or stack in front of the user, but does log it', () => {
    const log = vi.spyOn(console, 'error').mockImplementation(() => {})
    render(
      <ErrorBoundary>
        <Boom />
      </ErrorBoundary>,
    )
    expect(screen.queryByText(/kaboom/)).not.toBeInTheDocument()
    expect(log.mock.calls.some((c) => String(c[0]).includes('crashed while rendering'))).toBe(true)
  })
})
