/**
 * Sign-in page.
 *
 * Full-height split on wide screens: a neutral brand column (what BytePrism is,
 * shown as a carousel of its own screens, ShowcaseCarousel) beside the form. Below
 * lg it is one centred column: no floating card, no brand column. Every colour
 * is a token, so it follows the same neutral-surfaces rule as the app inside
 * (ADR 0004). Shown outside the app shell.
 *
 * Client-only mock: any well-formed email and non-empty password signs in, and
 * the page says so up front, with a one-tap demo account, instead of showing
 * SSO, password reset or sign-up affordances that do not exist. A product that
 * claims never to misrepresent its data should not start by misrepresenting its
 * own sign-in. A signed-in visitor is redirected straight inside.
 */

import { useEffect, useRef, useState, type FormEvent, type KeyboardEvent } from 'react'
import { Navigate, useLocation, useNavigate } from 'react-router-dom'
import { useAuth } from '../data/authStore'
import { BytebeamLogo } from '../../../shared/brand/BytebeamLogo'
import { Icon } from '../../../shared/ui/Icon'
import { ShowcaseCarousel } from './ShowcaseCarousel'

/** How long the sign-in hands off: the dark brand column and the form fade into
 *  the canvas — already the app's theme — before the app (and its boot screen)
 *  takes over, so the only change in brightness is the column that is leaving,
 *  and it eases rather than snaps. */
export const HANDOFF_MS = 320

function prefersReducedMotion(): boolean {
  return window.matchMedia?.('(prefers-reduced-motion: reduce)').matches === true
}

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/

/** The demo identity the one-tap button fills — the same one the e2e suite uses. */
export const DEMO_EMAIL = 'operator@fleet.test'
const DEMO_PASSWORD = 'demo'

interface FieldErrors {
  email?: string
  password?: string
}

/** Per-field validation, so each message sits next to (and is announced with)
 *  the field it is about, rather than one line covering both. */
export function validateSignIn(email: string, password: string): FieldErrors {
  const errors: FieldErrors = {}
  const trimmed = email.trim()
  if (!trimmed) errors.email = 'Enter your email.'
  else if (!EMAIL_RE.test(trimmed)) errors.email = 'Enter a valid email address.'
  if (!password.trim()) errors.password = 'Enter your password.'
  return errors
}

const inputClass =
  'min-h-[44px] w-full rounded-[var(--radius-control)] border bg-surface px-3 text-[14px] text-ink placeholder:text-muted aria-[invalid=true]:border-crit-ink focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-accent-mark'

export function LoginPage() {
  const user = useAuth((s) => s.user)
  const login = useAuth((s) => s.login)
  const navigate = useNavigate()
  const location = useLocation()
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [remember, setRemember] = useState(true)
  const [showPassword, setShowPassword] = useState(false)
  const [errors, setErrors] = useState<FieldErrors>({})
  const [capsLock, setCapsLock] = useState(false)
  const emailRef = useRef<HTMLInputElement | null>(null)
  const passwordRef = useRef<HTMLInputElement | null>(null)
  const submitRef = useRef<HTMLButtonElement | null>(null)
  const [leaving, setLeaving] = useState(false)
  const handoffTimer = useRef<number | undefined>(undefined)
  useEffect(() => () => window.clearTimeout(handoffTimer.current), [])

  const from = (location.state as { from?: string } | null)?.from ?? '/dashboards'

  if (user) return <Navigate to={from} replace />

  function onSubmit(event: FormEvent) {
    event.preventDefault()
    const next = validateSignIn(email, password)
    setErrors(next)
    // Focus the first field that needs fixing: its error is wired through
    // aria-describedby, so moving focus is also what announces it.
    if (next.email) return emailRef.current?.focus()
    if (next.password) return passwordRef.current?.focus()
    const enter = () => {
      login(email.trim(), remember)
      navigate(from, { replace: true })
    }
    // Reduced motion: no fade to wait for, so go straight in.
    if (prefersReducedMotion()) return enter()
    setLeaving(true)
    handoffTimer.current = window.setTimeout(enter, HANDOFF_MS)
  }

  function useDemoAccount() {
    setEmail(DEMO_EMAIL)
    setPassword(DEMO_PASSWORD)
    setErrors({})
    submitRef.current?.focus()
  }

  function trackCapsLock(event: KeyboardEvent<HTMLInputElement>) {
    setCapsLock(event.getModifierState('CapsLock'))
  }

  return (
    <main className="grid min-h-screen overflow-x-clip bg-canvas text-ink lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)] xl:grid-cols-[minmax(0,7fr)_minmax(0,5fr)]">
      {/* Brand column — an aside, not a heading: the page's first heading is
          the form's h1. */}
      {/* Always dark, whatever the user's theme: this column is the brand
          stage. data-theme scopes the dark tokens to it alone; the form beside it
          follows the user's theme, which is also the app's, so signing in
          changes nothing under the form — only this column leaves. */}
      <aside
        aria-label="About BytePrism"
        data-theme="dark"
        className={
          "hidden justify-center border-r border-shell-line bg-shell-panel [color-scheme:dark] transition-opacity duration-[320ms] ease-out" +
          (leaving ? " opacity-0" : "") +
          " px-12 py-10 text-shell-ink lg:sticky lg:top-0 lg:flex lg:h-svh xl:px-16"
        }
      >
        {/* One column of content, sized so the screenshot frame (1208:900, the
            app without its sidebar) is as large as the viewport height allows;
            the logo, copy, frame and footnote all share its left edge. */}
        <div className="flex h-full w-[min(100%,calc((100svh-462px)*1.342))] max-w-[880px] flex-col [@media(min-width:1920px)_and_(min-height:880px)]:max-w-none [@media(min-width:1920px)_and_(min-height:880px)]:[zoom:1.25] [@media(min-width:1920px)_and_(min-height:880px)]:w-[min(100%,calc((100svh/1.25-520px)*1.342))] [@media(min-width:2560px)_and_(min-height:1300px)]:[zoom:1.6] [@media(min-width:2560px)_and_(min-height:1300px)]:w-[min(100%,calc((100svh/1.6-520px)*1.342))] [@media(min-width:3200px)_and_(min-height:1700px)]:[zoom:2.1] [@media(min-width:3200px)_and_(min-height:1700px)]:w-[min(100%,calc((100svh/2.1-520px)*1.342))] justify-between gap-6">
          {/* The maker's mark leads: BytePrism is a Bytebeam product, and the
              page should say so before it says anything else. */}
          <BytebeamLogo height={44} />

          <div>
            <p className="text-[32px] leading-[1.15] font-semibold tracking-[-0.02em]">
              BytePrism
              <span className="ml-2.5 align-middle text-[14px] font-medium tracking-normal text-shell-muted">by Bytebeam</span>
            </p>
            <p className="mt-2 mb-7 text-[16px] leading-relaxed text-shell-muted">
              Fleet telemetry that never misrepresents its own data.
            </p>
            <ShowcaseCarousel theme="dark" />
          </div>

          <p className="text-[12px] text-shell-muted">Product screenshots over generated demo data · nothing leaves your browser</p>
        </div>
      </aside>

      {/* Form column */}
      {/* The sign-in page offers no theme picker; the theme is the one chosen in
          the app. On 2K/4K this column is zoomed (no viewport units inside it, so
          zoom is safe) so the form keeps its proportion to the screen instead of
          shrinking to a small island. */}
      <div className="flex min-w-0 flex-col px-5 py-5 sm:px-10 lg:px-12 lg:py-10 [@media(min-width:1920px)_and_(min-height:880px)]:[zoom:1.25] [@media(min-width:2560px)_and_(min-height:1300px)]:[zoom:1.6] [@media(min-width:3200px)_and_(min-height:1700px)]:[zoom:2.1]">
        <div className="flex items-center lg:h-11">
          <BytebeamLogo height={36} className="lg:hidden" />
        </div>

        <div
          className={
            "flex flex-1 items-center justify-center py-10 transition-opacity duration-[320ms] ease-out lg:py-0" +
            (leaving ? " pointer-events-none opacity-0" : "")
          }
          aria-busy={leaving || undefined}
        >
          <form onSubmit={onSubmit} noValidate aria-labelledby="login-heading" className="w-full max-w-[384px]">
            <h1 id="login-heading" className="text-[24px] leading-tight font-semibold tracking-[-0.01em]">
              Sign in to BytePrism
            </h1>
            <p className="mt-2 text-[14px] text-muted">Use your Bytebeam fleet workspace account.</p>

            {/* The one true fact about this sign-in, said first and plainly. */}
            <div className="mt-6 flex flex-col items-start gap-2.5 rounded-[var(--radius-control)] bg-accent-weak p-3.5">
              <p className="flex items-start gap-2 text-[13px] text-ink">
                <Icon name="sparkle" className="mt-0.5 text-[12px]" />
                Demo workspace: any email and password signs you in.
              </p>
              <button
                type="button"
                onClick={useDemoAccount}
                className="min-h-[36px] rounded-[var(--radius-control)] border border-accent-mark bg-surface px-3 text-[13px] font-medium text-accent-text hover:bg-sunken"
              >
                Use demo account
              </button>
            </div>

            <div className="mt-6">
              <label htmlFor="login-email" className="mb-1.5 block text-[13px] font-medium text-ink">
                Email
              </label>
              <input
                id="login-email"
                ref={emailRef}
                name="email"
                type="email"
                autoComplete="email"
                autoFocus
                placeholder="you@company.com"
                value={email}
                aria-invalid={errors.email ? true : undefined}
                aria-describedby={errors.email ? 'login-email-error' : undefined}
                onChange={(e) => {
                  setEmail(e.target.value)
                  setErrors((prev) => ({ ...prev, email: undefined }))
                }}
                className={`${inputClass} border-line-strong`}
              />
              {errors.email && (
                <p id="login-email-error" className="mt-1.5 flex items-center gap-1.5 text-[13px] text-crit-ink">
                  <Icon name="error" className="text-[12px]" />
                  {errors.email}
                </p>
              )}
            </div>

            <div className="mt-4">
              <label htmlFor="login-password" className="mb-1.5 block text-[13px] font-medium text-ink">
                Password
              </label>
              <div className="relative">
                <input
                  id="login-password"
                  ref={passwordRef}
                  name="password"
                  type={showPassword ? 'text' : 'password'}
                  autoComplete="current-password"
                  placeholder="Enter your password"
                  value={password}
                  aria-invalid={errors.password ? true : undefined}
                  aria-describedby={
                    [errors.password ? 'login-password-error' : '', capsLock ? 'login-caps' : ''].filter(Boolean).join(' ') ||
                    undefined
                  }
                  onKeyDown={trackCapsLock}
                  onKeyUp={trackCapsLock}
                  onBlur={() => setCapsLock(false)}
                  onChange={(e) => {
                    setPassword(e.target.value)
                    setErrors((prev) => ({ ...prev, password: undefined }))
                  }}
                  className={`${inputClass} border-line-strong pr-12`}
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((v) => !v)}
                  aria-label={showPassword ? 'Hide password' : 'Show password'}
                  aria-pressed={showPassword}
                  className="absolute inset-y-0 right-0 flex w-11 items-center justify-center rounded-r-[var(--radius-control)] text-muted hover:text-ink"
                >
                  <Icon name={showPassword ? 'eyeOff' : 'eye'} className="text-[16px]" />
                </button>
              </div>
              {errors.password && (
                <p id="login-password-error" className="mt-1.5 flex items-center gap-1.5 text-[13px] text-crit-ink">
                  <Icon name="error" className="text-[12px]" />
                  {errors.password}
                </p>
              )}
              {capsLock && (
                <p id="login-caps" className="mt-1.5 text-[13px] text-warn-ink">
                  Caps Lock is on.
                </p>
              )}
            </div>

            {/* The whole row is the target: 44px tall for a gloved thumb on a tablet. */}
            <label className="mt-2 flex min-h-[44px] cursor-pointer items-center gap-2.5 text-[14px] text-ink">
              <input
                type="checkbox"
                checked={remember}
                onChange={(e) => setRemember(e.target.checked)}
                className="h-[18px] w-[18px] accent-[var(--color-accent-mark)]"
              />
              Keep me signed in
            </label>

            <button
              ref={submitRef}
              type="submit"
              className="mt-4 min-h-[44px] w-full rounded-[var(--radius-control)] bg-accent px-3 text-[15px] font-semibold text-accent-ink hover:bg-[color-mix(in_oklab,var(--color-accent)_88%,var(--color-ink))]"
            >
              Sign in
            </button>
          </form>
        </div>
      </div>
    </main>
  )
}
