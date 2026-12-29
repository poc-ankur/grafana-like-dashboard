/** A temporary password cannot reach the app by any address. */

import { render, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import App from './App'

beforeEach(() => {
  const user = { id: '1', email: 'new@fleet.test', guest: false, admin: true, mustChangePassword: true }
  vi.stubGlobal('fetch', async (url: string) =>
    url === '/api/auth' ? new Response(JSON.stringify({ user, endsInMs: 600_000, serverNow: Date.now() })) : new Response('{}', { status: 503 }),
  )
})
afterEach(() => vi.unstubAllGlobals())

describe('App with a temporary password', () => {
  it.each(['/', '/dashboards', '/users', '/account/password', '/nowhere'])('shows only the choose-password screen at %s', async (path) => {
    window.history.pushState({}, '', path)
    render(<App />)
    expect(await screen.findByRole('heading', { name: 'Choose your password' })).toBeVisible()
    expect(screen.queryByRole('navigation')).toBeNull()
  })
})
