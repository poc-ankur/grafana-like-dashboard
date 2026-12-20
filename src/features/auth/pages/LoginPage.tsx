/**
 * Login page.
 *
 * A single elevated card centered on a branded gradient. The left half is a
 * teal brand panel (logo, welcome, benefit bullets); the right half is the
 * sign-in form. Below lg the brand panel is hidden and the form carries the
 * logo. Shown outside the app shell.
 *
 * Client-only mock: any email/password is accepted, but the email must be
 * non-empty and well-formed. "Remember me" controls whether the session is kept
 * across restarts. Forgot-password, Sign-up and Google are intentional UI stubs
 * — they explain that they are not wired up rather than failing silently. A
 * signed-in visitor is redirected straight inside.
 */

import { useState, type FormEvent } from 'react'
import { Navigate, useLocation, useNavigate } from 'react-router-dom'
import { useAuth } from '../data/authStore'
import { BytebeamLogo } from '../../../shared/brand/BytebeamLogo'
import { Icon } from "../../../shared/ui/Icon";

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/

const BENEFITS = [
  'Secure sign-in to your fleet workspace',
  'Live telemetry across thousands of devices',
  'Drill into any vehicle, honest about stale data',
]

export function LoginPage() {
  const user = useAuth((s) => s.user)
  const login = useAuth((s) => s.login)
  const navigate = useNavigate()
  const location = useLocation()
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [remember, setRemember] = useState(true)
  const [showPassword, setShowPassword] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [notice, setNotice] = useState<string | null>(null)

  const from = (location.state as { from?: string } | null)?.from ?? '/dashboards'

  if (user) return <Navigate to={from} replace />

  function stub(label: string) {
    setNotice(`${label} isn’t available in this demo.`)
  }

  function onSubmit(event: FormEvent) {
    event.preventDefault()
    setNotice(null)
    if (!email.trim() || !password.trim()) {
      setError('Enter both an email and a password.')
      return
    }
    if (!EMAIL_RE.test(email.trim())) {
      setError('Enter a valid email address.')
      return
    }
    login(email.trim(), remember)
    navigate(from, { replace: true })
  }

  return (
    <div
      className="flex min-h-screen items-center justify-center p-4 sm:p-6"
      style={{
        background:
          'radial-gradient(1100px 620px at 15% -10%, color-mix(in oklab, var(--color-accent) 30%, var(--color-canvas)), var(--color-canvas) 62%)',
      }}
    >
      <div className="grid w-full max-w-[980px] overflow-hidden rounded-[20px] bg-surface shadow-[0_30px_80px_-24px_rgba(15,23,24,0.45)] ring-1 ring-line lg:grid-cols-[1.05fr_1fr]">
        {/* Brand panel */}
        <div
          className="relative hidden flex-col justify-between gap-10 p-10 text-white lg:flex"
          style={{
            background:
              'linear-gradient(155deg, var(--color-accent), color-mix(in oklab, var(--color-accent) 55%, #0a2a26))',
          }}
        >
          <BytebeamLogo height={26} />

          <div>
            <h2 className="text-[30px] font-semibold leading-tight tracking-[-0.02em]">Welcome back</h2>
            <p className="mt-3 max-w-[320px] text-[14px] leading-relaxed text-white/80">
              Sign in to Bytebeam to monitor your connected vehicle fleet — live, accurate, and fast at scale.
            </p>

            <ul className="mt-8 flex flex-col gap-3.5">
              {BENEFITS.map((benefit) => (
                <li key={benefit} className="flex items-start gap-3 text-[14px] text-white/90">
                  <span className="mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-white/15">
                    <Icon name="check" className="text-[12px]" />
                  </span>
                  {benefit}
                </li>
              ))}
            </ul>
          </div>

          <p className="text-[12px] text-white/60">Fleet telemetry, built to never misrepresent its own data.</p>
        </div>

        {/* Form panel */}
        <div className="flex items-center justify-center bg-surface px-6 py-10 text-ink sm:px-10">
          <form onSubmit={onSubmit} noValidate aria-labelledby="login-heading" className="w-full max-w-[360px]">
            <BytebeamLogo height={24} className="mb-8 lg:hidden" />

            <h1 id="login-heading" className="text-[24px] font-semibold tracking-[-0.01em]">
              Log in
            </h1>
            <p className="mt-1 mb-7 text-[14px] text-muted">Sign in to your Bytebeam fleet workspace.</p>

            <label htmlFor="login-email" className="mb-1 block text-[12px] font-medium text-muted">
              Email
            </label>
            <input
              id="login-email"
              name="email"
              type="email"
              autoComplete="email"
              autoFocus
              placeholder="you@company.com"
              value={email}
              onChange={(e) => {
                setEmail(e.target.value)
                setError(null)
              }}
              className="mb-4 w-full rounded-[8px] border border-line bg-canvas px-3 py-2.5 text-[14px] text-ink outline-none placeholder:text-muted/70 focus:border-accent-mark focus:ring-2 focus:ring-accent-mark/25"
            />

            <label htmlFor="login-password" className="mb-1 block text-[12px] font-medium text-muted">
              Password
            </label>
            <div className="relative mb-3">
              <input
                id="login-password"
                name="password"
                type={showPassword ? 'text' : 'password'}
                autoComplete="current-password"
                placeholder="Enter your password"
                value={password}
                onChange={(e) => {
                  setPassword(e.target.value)
                  setError(null)
                }}
                className="w-full rounded-[8px] border border-line bg-canvas px-3 py-2.5 pr-10 text-[14px] text-ink outline-none placeholder:text-muted/70 focus:border-accent-mark focus:ring-2 focus:ring-accent-mark/25"
              />
              <button
                type="button"
                onClick={() => setShowPassword((v) => !v)}
                aria-label={showPassword ? 'Hide password' : 'Show password'}
                aria-pressed={showPassword}
                className="absolute inset-y-0 right-0 flex w-10 items-center justify-center text-muted hover:text-ink"
              >
                {showPassword ? (
                  <Icon name="eyeOff" className="text-[16px]" />
                ) : (
                  <Icon name="eye" className="text-[16px]" />
                )}
              </button>
            </div>

            <div className="mb-5 flex items-center justify-between">
              <label className="flex cursor-pointer items-center gap-2 text-[13px] text-muted">
                <input
                  type="checkbox"
                  checked={remember}
                  onChange={(e) => setRemember(e.target.checked)}
                  className="h-4 w-4 accent-[var(--color-accent)]"
                />
                Remember me
              </label>
              <button
                type="button"
                onClick={() => stub('Password reset')}
                className="text-[13px] font-medium text-accent-text hover:underline"
              >
                Forgot password?
              </button>
            </div>

            {error && (
              <p role="alert" className="mb-4 text-[13px] text-crit-ink">
                {error}
              </p>
            )}

            <button
              type="submit"
              className="w-full rounded-[8px] bg-accent px-3 py-2.5 text-[14px] font-semibold text-accent-ink transition-opacity hover:opacity-95"
            >
              Log in
            </button>

            <div className="my-5 flex items-center gap-3 text-[12px] text-muted">
              <span className="h-px flex-1 bg-line" />
              or
              <span className="h-px flex-1 bg-line" />
            </div>

            <button
              type="button"
              onClick={() => stub('Google sign-in')}
              className="flex w-full items-center justify-center gap-2.5 rounded-[8px] border border-line bg-surface px-3 py-2.5 text-[14px] font-medium text-ink hover:bg-canvas"
            >
              <svg width="18" height="18" viewBox="0 0 48 48" aria-hidden="true">
                <path fill="#FFC107" d="M43.6 20.1H42V20H24v8h11.3C33.7 32.7 29.3 36 24 36c-6.6 0-12-5.4-12-12s5.4-12 12-12c3.1 0 5.8 1.2 7.9 3l5.7-5.7C34 6.1 29.3 4 24 4 13 4 4 13 4 24s9 20 20 20 20-9 20-20c0-1.3-.1-2.7-.4-3.9z" />
                <path fill="#FF3D00" d="M6.3 14.7l6.6 4.8C14.7 15.1 19 12 24 12c3.1 0 5.8 1.2 7.9 3l5.7-5.7C34 6.1 29.3 4 24 4 16.3 4 9.7 8.3 6.3 14.7z" />
                <path fill="#4CAF50" d="M24 44c5.2 0 9.9-2 13.4-5.2l-6.2-5.2C29.2 35.1 26.7 36 24 36c-5.2 0-9.6-3.3-11.3-7.9l-6.5 5C9.5 39.6 16.2 44 24 44z" />
                <path fill="#1976D2" d="M43.6 20.1H42V20H24v8h11.3c-.8 2.2-2.2 4.2-4.1 5.6l6.2 5.2C37 39.2 44 34 44 24c0-1.3-.1-2.7-.4-3.9z" />
              </svg>
              Continue with Google
            </button>

            {notice && (
              <p role="status" className="mt-4 text-[12px] text-muted">
                {notice}
              </p>
            )}

            <p className="mt-6 text-center text-[13px] text-muted">
              Don’t have an account?{' '}
              <button type="button" onClick={() => stub('Sign up')} className="font-medium text-accent-text hover:underline">
                Sign up
              </button>
            </p>

            <p className="mt-4 text-center text-[12px] text-muted/80">
              Demo sign-in — any email and password are accepted.
            </p>
          </form>
        </div>
      </div>
    </div>
  )
}
