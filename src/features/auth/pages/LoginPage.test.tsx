/**
 * Sign-in page — the gate in front of everything.
 *
 * Auth is a documented mock, so the behaviour worth protecting is not
 * credential checking: it is that the form validates before it lets anyone
 * through, that each error is tied to its own field and focus goes there, that
 * "keep me signed in" puts the session in the storage it claims, and that the
 * page is honest about being a demo instead of showing sign-in routes that do
 * not exist.
 */

import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { useAuth } from '../data/authStore'
import { useUi } from '../../../app/uiStore'
import { DEMO_EMAIL, HANDOFF_MS, validateSignIn } from '../domain/signIn'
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
    useAuth.setState({ user: null })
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

  it('signs in with a valid email and navigates onward', async () => {
    renderLogin()
    await userEvent.type(screen.getByLabelText('Email'), '  operator@fleet.test  ')
    await userEvent.type(screen.getByLabelText('Password'), 'demo')
    await submit()

    await waitFor(() => expect(useAuth.getState().user).toBe('operator@fleet.test'))
    expect(await screen.findByRole('heading', { name: 'Fleet overview' })).toBeVisible()
  })

  it('keeps the session across restarts only when "keep me signed in" is checked', async () => {
    renderLogin()
    await userEvent.click(screen.getByRole('checkbox', { name: 'Keep me signed in' }))
    await userEvent.type(screen.getByLabelText('Email'), 'operator@fleet.test')
    await userEvent.type(screen.getByLabelText('Password'), 'demo')
    await submit()

    // Unchecked: the session must not outlive the tab.
    await waitFor(() => expect(sessionStorage.getItem('byteprism.user')).not.toBeNull())
    expect(sessionStorage.getItem('byteprism.user')).toBe('operator@fleet.test')
    expect(localStorage.getItem('byteprism.user')).toBeNull()
  })

  it('says it is a demo up front, and "Use demo account" fills the form and readies sign-in', async () => {
    renderLogin()
    expect(screen.getByText(/any email and password signs you in/)).toBeVisible()

    await userEvent.click(screen.getByRole('button', { name: 'Use demo account' }))
    expect(screen.getByLabelText('Email')).toHaveValue(DEMO_EMAIL)
    expect(screen.getByLabelText('Password')).not.toHaveValue('')
    expect(screen.getByRole('button', { name: 'Sign in' })).toHaveFocus()

    await userEvent.keyboard('{Enter}')
    await waitFor(() => expect(useAuth.getState().user).toBe(DEMO_EMAIL))
  })

  // Regression for the login audit (L2): the page used to offer Google SSO,
  // password reset and sign-up, none of which exist in this client-only demo.
  it('offers no sign-in routes that do not exist', () => {
    renderLogin()
    expect(screen.queryByRole('button', { name: /Google/ })).toBeNull()
    expect(screen.queryByRole('button', { name: /Forgot password/ })).toBeNull()
    expect(screen.queryByRole('button', { name: /Sign up/ })).toBeNull()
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
    useAuth.setState({ user: null })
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

  it('fades the brand column and form out, then signs in once the handoff has run', () => {
    vi.useFakeTimers()
    renderLogin()
    fill()
    fireEvent.click(screen.getByRole('button', { name: 'Sign in' }))

    expect(screen.getByRole('complementary', { name: 'About BytePrism' })).toHaveClass('opacity-0')
    expect(useAuth.getState().user).toBeNull()

    act(() => vi.advanceTimersByTime(HANDOFF_MS))
    expect(useAuth.getState().user).toBe('operator@fleet.test')
  })

  it('cannot be submitted twice while handing off', () => {
    vi.useFakeTimers()
    renderLogin()
    fill()
    fireEvent.click(screen.getByRole('button', { name: 'Sign in' }))
    expect(screen.getByRole('form', { name: 'Sign in to BytePrism' }).parentElement).toHaveAttribute('aria-busy', 'true')
  })

  it('goes straight in under prefers-reduced-motion — there is no fade to wait for', () => {
    vi.spyOn(window, 'matchMedia').mockImplementation(
      (query: string) => ({ matches: query.includes('reduce'), media: query, addEventListener() {}, removeEventListener() {} }) as unknown as MediaQueryList,
    )
    renderLogin()
    fill()
    fireEvent.click(screen.getByRole('button', { name: 'Sign in' }))
    expect(useAuth.getState().user).toBe('operator@fleet.test')
  })
})

