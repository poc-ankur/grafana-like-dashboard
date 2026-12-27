/**
 * Sign-in page — the gate in front of everything.
 *
 * The server checks credentials (api/api.test.ts). What is protected here is
 * that the form validates before it asks, that each error is tied to its own
 * field and focus goes there, that the server's answer is shown, and that the
 * page offers only sign-in routes that exist.
 */

import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { useAuth } from '../data/authStore'
import { useUi } from '../../../app/uiStore'
import { HANDOFF_MS, validateSignIn } from '../domain/signIn'
import { LoginPage } from './LoginPage'

function renderLogin() {
  return render(
    <MemoryRouter initialEntries={['/login']}>
      <Routes>
        <Route path="/login" element={<LoginPage />} />
        <Route path="/dashboards" element={<h1>Fleet overview</h1>} />
      </Routes>
    </MemoryRouter>,
  )
}

/** The auth endpoint, answering as the server would. */
let answer: { status: number; body: unknown }
const posted = vi.fn()
const signedInAs = (email: string) => ({ status: 200, body: { user: { id: '1', email, guest: false } } })

beforeEach(() => {
  answer = signedInAs('operator@fleet.test')
  posted.mockReset()
  vi.stubGlobal('fetch', async (url: string, init?: RequestInit) => {
    posted(url, init?.body ? JSON.parse(String(init.body)) : undefined)
    return new Response(JSON.stringify(answer.body), { status: answer.status })
  })
})
afterEach(() => vi.unstubAllGlobals())

const submit = () => userEvent.click(screen.getByRole('button', { name: 'Sign in' }))

describe('validateSignIn', () => {
  it('reports each field on its own', () => {
    expect(validateSignIn('', '')).toEqual({ email: 'Enter your email.', password: 'Enter your password.' })
    expect(validateSignIn('not-an-email', 'x')).toEqual({ email: 'Enter a valid email address.' })
    expect(validateSignIn('  operator@fleet.test ', '   ')).toEqual({ password: 'Enter your password.' })
    expect(validateSignIn('operator@fleet.test', 'demo')).toEqual({})
  })
})

describe('LoginPage', () => {
  beforeEach(() => {
    // The store is a module singleton created at import time, so clearing
    // storage is not enough — the in-memory user has to be reset too.
    useAuth.setState({ user: null, status: 'ready' })
    localStorage.clear()
    sessionStorage.clear()
  })

  it('is one main landmark whose first heading is the sign-in h1', () => {
    renderLogin()
    expect(screen.getAllByRole('main')).toHaveLength(1)
    const headings = screen.getAllByRole('heading')
    expect(headings[0]).toHaveAccessibleName('Sign in to BytePrism')
    expect(headings[0]!.tagName).toBe('H1')
  })

  it('rejects a malformed email, marks only that field, and keeps focus on it', async () => {
    renderLogin()
    const email = screen.getByLabelText('Email')
    await userEvent.type(email, 'not-an-email')
    await userEvent.type(screen.getByLabelText('Password'), 'demo')
    await submit()

    expect(email).toHaveAttribute('aria-invalid', 'true')
    expect(email).toHaveAccessibleDescription('Enter a valid email address.')
    expect(email).toHaveFocus()
    expect(screen.getByLabelText('Password')).not.toHaveAttribute('aria-invalid')
    expect(useAuth.getState().user).toBeNull()
  })

  it('on an empty submit marks both fields and focuses the first one', async () => {
    renderLogin()
    await submit()

    expect(screen.getByLabelText('Email')).toHaveAccessibleDescription('Enter your email.')
    expect(screen.getByLabelText('Password')).toHaveAccessibleDescription('Enter your password.')
    expect(screen.getByLabelText('Email')).toHaveFocus()
  })

  it('focuses the password when only the password is missing', async () => {
    renderLogin()
    await userEvent.type(screen.getByLabelText('Email'), 'operator@fleet.test')
    await submit()

    expect(screen.getByLabelText('Password')).toHaveFocus()
    expect(screen.getByLabelText('Password')).toHaveAttribute('aria-invalid', 'true')
  })

  it('clears only the corrected field\'s error', async () => {
    renderLogin()
    await submit()
    await userEvent.type(screen.getByLabelText('Email'), 'o')

    expect(screen.queryByText('Enter your email.')).toBeNull()
    expect(screen.getByText('Enter your password.')).toBeVisible()
  })

  const fillIn = async (email = 'operator@fleet.test', password = 'correct horse') => {
    await userEvent.type(screen.getByLabelText('Email'), email)
    await userEvent.type(screen.getByLabelText('Password'), password)
  }

  it('sends the trimmed email and navigates onward', async () => {
    renderLogin()
    await fillIn('  operator@fleet.test  ')
    await submit()

    expect(posted).toHaveBeenCalledWith('/api/auth?action=login', { email: 'operator@fleet.test', password: 'correct horse' })
    await waitFor(() => expect(useAuth.getState().user).toBe('operator@fleet.test'))
    expect(await screen.findByRole('heading', { name: 'Fleet overview' })).toBeVisible()
  })

  it('shows the server’s refusal and stays on the page', async () => {
    answer = { status: 401, body: { error: 'Email or password is wrong.', code: 'wrong_credentials' } }
    renderLogin()
    await fillIn()
    await submit()

    expect(await screen.findByRole('alert')).toHaveTextContent('Email or password is wrong.')
    expect(useAuth.getState().user).toBeNull()
    expect(screen.getByRole('button', { name: 'Sign in' })).toBeEnabled()
  })

  // Regression: a server that answered "I broke" was reported as unreachable.
  it('tells a server that broke from one that cannot be reached', async () => {
    answer = { status: 500, body: { error: 'something broke', code: 'server_fault', ref: '7f3a91c2' } }
    renderLogin()
    await fillIn()
    await submit()
    const alert = await screen.findByRole('alert')
    expect(alert).toHaveTextContent('Something broke on the server. Try again. Ref 7f3a91c2')
    expect(alert).not.toHaveTextContent('something broke')
    expect(alert).not.toHaveTextContent('could not be reached')
  })

  it('says so when the server cannot be reached', async () => {
    vi.stubGlobal('fetch', async () => {
      throw new TypeError('offline')
    })
    renderLogin()
    await fillIn()
    await submit()
    expect(await screen.findByRole('alert')).toHaveTextContent('The server could not be reached')
  })

  it('creates an account, asking for a long enough password first', async () => {
    renderLogin()
    await userEvent.click(screen.getByRole('button', { name: 'Create an account' }))
    expect(screen.getByRole('heading', { name: 'Create your BytePrism account' })).toBeVisible()
    await fillIn('new@fleet.test', 'short')
    await userEvent.click(screen.getByRole('button', { name: 'Create account' }))
    expect(screen.getByLabelText('Password')).toHaveAccessibleDescription('Use at least 8 characters.')
    expect(posted).not.toHaveBeenCalled()

    await userEvent.type(screen.getByLabelText('Password'), '-but-longer')
    await userEvent.click(screen.getByRole('button', { name: 'Create account' }))
    expect(posted.mock.calls[0]![0]).toBe('/api/auth?action=signup')
  })

  it('opens the demo in one press, saying it is private and temporary', async () => {
    answer = { status: 200, body: { user: { id: '2', email: 'guest@guest.invalid', guest: true } } }
    renderLogin()
    expect(screen.getByText(/private demo workspace that lasts up to 2 hours/)).toBeVisible()

    await userEvent.click(screen.getByRole('button', { name: 'Try the demo' }))
    await waitFor(() => expect(useAuth.getState().user).toBe('Demo guest'))
  })

  // Regression for the login audit (L2): offer no route that does not exist.
  it('offers no single sign-on or self-service password reset', () => {
    renderLogin()
    expect(screen.queryByRole('button', { name: /Google/ })).toBeNull()
    expect(screen.queryByRole('button', { name: /Forgot password/ })).toBeNull()
    expect(screen.getByText(/Ask the workspace owner to reset it/)).toBeVisible()
  })

  it('warns when Caps Lock is on while typing the password', async () => {
    renderLogin()
    const password = screen.getByLabelText('Password')
    await userEvent.click(password)
    await userEvent.keyboard('{CapsLock}a')

    expect(screen.getByText('Caps Lock is on.')).toBeVisible()
    expect(password).toHaveAccessibleDescription('Caps Lock is on.')
  })

  it('exposes the password toggle state to assistive tech', async () => {
    renderLogin()
    const toggle = screen.getByRole('button', { name: 'Show password' })
    expect(toggle).toHaveAttribute('aria-pressed', 'false')

    await userEvent.click(toggle)
    expect(screen.getByRole('button', { name: 'Hide password' })).toHaveAttribute('aria-pressed', 'true')
    expect(screen.getByLabelText('Password')).toHaveAttribute('type', 'text')
  })

  it('offers no theme picker', () => {
    renderLogin()
    expect(screen.queryByRole('button', { name: /theme/i })).not.toBeInTheDocument()
  })

  it('carries the product tour in its brand column, not a heading above the form', () => {
    renderLogin()
    const aside = screen.getByRole('complementary', { name: 'About BytePrism' })
    expect(within(aside).getByRole('region', { name: 'BytePrism product tour' })).toBeInTheDocument()
    expect(within(aside).queryByRole('heading')).toBeNull()
  })
  // BytePrism is a Bytebeam product, and the page must say so: the maker's
  // logo leads the brand column and the product line names it.
  it('names Bytebeam as the maker, by logo and in words', () => {
    renderLogin()
    const aside = screen.getByRole('complementary', { name: 'About BytePrism' })
    const logo = within(aside).getByRole('img', { name: 'Bytebeam' })
    expect(Number(logo.getAttribute('height'))).toBeGreaterThanOrEqual(40)
    expect(within(aside).getByText('by Bytebeam')).toBeInTheDocument()
    expect(screen.getByText('Use your Bytebeam fleet workspace account.')).toBeInTheDocument()
  })
})

// Option A from the theme review: the brand column is a fixed dark stage, the
// form follows the user's theme (which is the app's), and signing in fades the
// dark column away instead of snapping the whole screen from dark to light.
describe('LoginPage — dark brand, form follows the theme', () => {
  beforeEach(() => {
    useAuth.setState({ user: null, status: 'ready' })
    localStorage.clear()
    sessionStorage.clear()
  })
  afterEach(() => {
    vi.useRealTimers()
    vi.restoreAllMocks()
  })

  function fill() {
    fireEvent.change(screen.getByLabelText('Email'), { target: { value: 'operator@fleet.test' } })
    fireEvent.change(screen.getByLabelText('Password'), { target: { value: 'demo' } })
  }

  it.each(['light', 'dark'] as const)('keeps the brand column dark when the app theme is %s', (theme) => {
    useUi.setState({ theme })
    renderLogin()
    expect(screen.getByRole('complementary', { name: 'About BytePrism' })).toHaveAttribute('data-theme', 'dark')
  })

  it('does not scope a theme onto the form: it inherits the app theme', () => {
    renderLogin()
    // The nearest theme scope above the form is <html> itself, i.e. the app's.
    expect(screen.getByRole('form', { name: 'Sign in to BytePrism' }).closest('[data-theme]')).toBe(document.documentElement)
  })

  it('fades the brand column and form out once the server has said yes', async () => {
    renderLogin()
    fill()
    fireEvent.click(screen.getByRole('button', { name: 'Sign in' }))

    await waitFor(() => expect(screen.getByRole('complementary', { name: 'About BytePrism' })).toHaveClass('opacity-0'))
    expect(await screen.findByRole('heading', { name: 'Fleet overview' }, { timeout: HANDOFF_MS * 4 })).toBeVisible()
  })

  it('cannot be submitted twice while signing in', () => {
    renderLogin()
    fill()
    fireEvent.click(screen.getByRole('button', { name: 'Sign in' }))
    expect(screen.getByRole('button', { name: 'Sign in' })).toBeDisabled()
    expect(screen.getByRole('form', { name: 'Sign in to BytePrism' }).parentElement).toHaveAttribute('aria-busy', 'true')
  })

  it('goes straight in under prefers-reduced-motion — there is no fade to wait for', async () => {
    vi.spyOn(window, 'matchMedia').mockImplementation(
      (query: string) => ({ matches: query.includes('reduce'), media: query, addEventListener() {}, removeEventListener() {} }) as unknown as MediaQueryList,
    )
    renderLogin()
    fill()
    fireEvent.click(screen.getByRole('button', { name: 'Sign in' }))
    expect(await screen.findByRole('heading', { name: 'Fleet overview' }, { timeout: HANDOFF_MS / 2 })).toBeVisible()
  })
})
