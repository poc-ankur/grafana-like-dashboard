/** The session ended mid-work: the same user signs in again and nothing is lost,
 *  and a demo, which cannot be signed in to, says so. */

import { act, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { sessionExpired, useSessionStatus } from '../../../shared/api/sessionStatus'
import { get, resetWorkspace, set } from '../../../shared/storage/workspace'
import { useAuth } from '../data/authStore'
import { SessionDialog } from './SessionDialog'

const fetch = vi.fn()
const reply = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status })
const onSignedIn = vi.fn()
const onStartOver = vi.fn()

function open() {
  render(
    <>
      <button type="button">Behind</button>
      <SessionDialog onSignedIn={onSignedIn} onStartOver={onStartOver} />
    </>,
  )
  screen.getByRole('button', { name: 'Behind' }).focus()
  act(() => sessionExpired())
}

beforeEach(() => {
  fetch.mockReset()
  onSignedIn.mockReset()
  onStartOver.mockReset()
  vi.stubGlobal('fetch', fetch)
  resetWorkspace()
  useSessionStatus.setState({ expired: false, asking: false })
  useAuth.setState({ user: 'ada@fleet.test', guest: false, status: 'ready' })
})

describe('SessionDialog', () => {
  it('is not there while the session is good', () => {
    render(<SessionDialog onSignedIn={onSignedIn} onStartOver={onStartOver} />)
    expect(screen.queryByRole('dialog')).toBeNull()
  })

  it('asks for the password only, and the email cannot be changed', async () => {
    open()
    expect(screen.getByRole('dialog', { name: 'Your session has parked itself.' })).toBeVisible()
    expect(screen.getByLabelText('Password')).toHaveFocus()
    await userEvent.type(screen.getByLabelText('Email'), 'x')
    expect(screen.getByLabelText('Email')).toHaveValue('ada@fleet.test')
  })

  it('signs in, saves the change that was refused, and gives focus back', async () => {
    fetch.mockResolvedValueOnce(reply({ data: null, revision: 2 }))
    await get('byteprism.dashboard')
    fetch.mockResolvedValueOnce(reply({ code: 'signed_out' }, 401))
    await expect(set('byteprism.dashboard', { mine: true })).rejects.toThrow()
    useSessionStatus.setState({ expired: false, asking: false })
    open()

    fetch.mockReset().mockResolvedValueOnce(reply({ user: { id: '1', email: 'ada@fleet.test', guest: false } })).mockResolvedValueOnce(reply({ revision: 3 }))
    await userEvent.type(screen.getByLabelText('Password'), 'correct horse{Enter}')

    await waitFor(() => expect(fetch).toHaveBeenCalledTimes(2))
    expect(JSON.parse(fetch.mock.calls[0]![1].body)).toMatchObject({ email: 'ada@fleet.test' })
    expect(JSON.parse(fetch.mock.calls[1]![1].body)).toEqual({ data: { mine: true }, baseRevision: 2 })
    expect(screen.queryByRole('dialog')).toBeNull()
    expect(screen.getByRole('button', { name: 'Behind' })).toHaveFocus()
    expect(onSignedIn).toHaveBeenCalledOnce()
  })

  it('stays open on a wrong password and says so', async () => {
    fetch.mockResolvedValueOnce(reply({ error: 'Email or password is wrong.', code: 'wrong_credentials' }, 401))
    open()
    await userEvent.type(screen.getByLabelText('Password'), 'nope{Enter}')
    expect(await screen.findByRole('alert')).toHaveTextContent('Email or password is wrong.')
    expect(screen.getByRole('dialog')).toBeVisible()
    expect(onSignedIn).not.toHaveBeenCalled()
  })

  it('keeps Tab inside, and Escape closes it without pretending to be signed in', async () => {
    open()
    await userEvent.tab({ shift: true })
    await userEvent.tab({ shift: true })
    expect(screen.getByRole('button', { name: 'Not now' })).toHaveFocus()
    await userEvent.tab()
    expect(screen.getByLabelText('Email')).toHaveFocus()
    await userEvent.keyboard('{Escape}')
    expect(screen.queryByRole('dialog')).toBeNull()
    expect(useSessionStatus.getState().expired).toBe(true)
  })
})

describe('SessionDialog for a demo', () => {
  beforeEach(() => useAuth.setState({ user: 'Demo guest', guest: true }))

  it('says the change was not saved, and starts a new demo on a fresh page', async () => {
    open()
    expect(screen.getByRole('dialog')).toHaveTextContent('Anything not yet saved is lost.')
    expect(screen.queryByLabelText('Password')).toBeNull()
    fetch.mockResolvedValueOnce(reply({ user: { id: '2', email: 'g@guest.invalid', guest: true } }))
    await userEvent.click(screen.getByRole('button', { name: 'Start a new demo' }))
    await waitFor(() => expect(onStartOver).toHaveBeenCalledWith('/dashboards'))
  })

  it('leads to the sign-in page', async () => {
    open()
    await userEvent.click(screen.getByRole('button', { name: 'Sign in or create an account' }))
    expect(onStartOver).toHaveBeenCalledWith('/login')
  })
})
