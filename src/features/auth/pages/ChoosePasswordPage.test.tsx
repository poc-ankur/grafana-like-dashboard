/** The only screen a temporary password reaches. */

import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { useAuth } from '../data/authStore'
import { ChoosePasswordPage } from './ChoosePasswordPage'

const posted = vi.fn()
let answer: { status: number; body: unknown }

beforeEach(() => {
  answer = { status: 200, body: { ok: true } }
  posted.mockReset()
  vi.stubGlobal('fetch', async (url: string, init?: RequestInit) => {
    posted(url, init?.body ? JSON.parse(String(init.body)) : undefined)
    return new Response(JSON.stringify(answer.body), { status: answer.status })
  })
  useAuth.setState({ user: 'new@fleet.test', mustChange: true, status: 'ready' })
})
afterEach(() => vi.unstubAllGlobals())

async function fill(current: string, next: string) {
  await userEvent.type(screen.getByLabelText('Temporary password'), current)
  await userEvent.type(screen.getByLabelText('New password'), next)
  await userEvent.type(screen.getByLabelText('Repeat new password'), next)
  await userEvent.click(screen.getByRole('button', { name: 'Save and continue' }))
}

describe('ChoosePasswordPage', () => {
  it('lets the user through once their own password is saved', async () => {
    render(<ChoosePasswordPage />)
    expect(screen.getByRole('heading', { name: 'Choose your password' })).toBeVisible()
    await fill('temp-pass-123', 'my own password')
    expect(posted).toHaveBeenCalledWith('/api/auth?action=password', { current: 'temp-pass-123', next: 'my own password' })
    expect(useAuth.getState().mustChange).toBe(false)
  })

  it('stays, saying why, when the server refuses', async () => {
    answer = { status: 400, body: { error: 'Your current password is wrong.', code: 'wrong_credentials' } }
    render(<ChoosePasswordPage />)
    await fill('wrong', 'my own password')
    expect(await screen.findByRole('alert')).toHaveTextContent('Your current password is wrong.')
    expect(useAuth.getState().mustChange).toBe(true)
  })

  it('offers signing out as the only other way', async () => {
    const assign = vi.fn()
    vi.stubGlobal('location', { ...window.location, assign })
    render(<ChoosePasswordPage />)
    await userEvent.click(screen.getByRole('button', { name: 'Sign out' }))
    expect(posted).toHaveBeenCalledWith('/api/auth?action=logout', undefined)
    expect(assign).toHaveBeenCalledWith('/login')
  })
})
