/**
 * Asks for the password again when the session ended while the app was open.
 *
 * The page behind stays as it was, and a change refused for want of a session is
 * saved after signing in. The email cannot be changed: someone else signing in
 * here would save the first person's dashboards to their own account. A demo has
 * no password, so it can only be started over.
 */

import { useEffect, useRef, useState, type FormEvent } from 'react'
import { errorCopy } from '../../../shared/api/errorCopy'
import { errorFromReply } from '../../../shared/api/apiError'
import { sessionRestored, stopAsking, useSessionStatus } from '../../../shared/api/sessionStatus'
import { resumeSaves } from '../../../shared/storage/workspace'
import { Icon } from '../../../shared/ui/Icon'
import { keepTabInside } from '../../../shared/ui/keepTabInside'
import { useAuth } from '../data/authStore'

interface SessionDialogProps {
  onSignedIn: () => void
  /** Loads the page at `path` afresh, so nothing of the old workspace stays. */
  onStartOver: (path: string) => void
}

export function SessionDialog(props: SessionDialogProps) {
  const asking = useSessionStatus((s) => s.asking)
  return asking ? <OpenDialog {...props} /> : null
}

const primary = 'min-h-[44px] rounded-[var(--radius-control)] bg-accent px-4 text-[14px] font-semibold text-accent-ink disabled:opacity-60'
const secondary = 'min-h-[44px] rounded-[var(--radius-control)] border border-line-strong bg-surface px-4 text-[14px] font-medium text-ink hover:bg-sunken'
const inputClass = 'min-h-[44px] w-full rounded-[var(--radius-control)] border border-line-strong bg-surface px-3 text-[14px] text-ink read-only:bg-sunken read-only:text-muted'

function OpenDialog({ onSignedIn, onStartOver }: SessionDialogProps) {
  const user = useAuth((s) => s.user)
  const guest = useAuth((s) => s.guest)
  const login = useAuth((s) => s.login)
  const startDemo = useAuth((s) => s.startDemo)
  const [password, setPassword] = useState('')
  const [failure, setFailure] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const dialogRef = useRef<HTMLDivElement | null>(null)
  const passwordRef = useRef<HTMLInputElement | null>(null)

  // Focus in on open; back to where it was on close.
  useEffect(() => {
    const before = document.activeElement
    ;(passwordRef.current ?? dialogRef.current?.querySelector('button'))?.focus()
    return () => {
      if (before instanceof HTMLElement) before.focus()
    }
  }, [])

  async function attempt(enter: () => Promise<string | null>, done: () => void) {
    setBusy(true)
    setFailure(null)
    const problem = await enter()
    setBusy(false)
    if (!problem) return done()
    setFailure(problem)
    passwordRef.current?.focus()
  }

  function onSubmit(event: FormEvent) {
    event.preventDefault()
    if (busy) return
    if (!password) {
      setFailure('Enter your password.')
      return passwordRef.current?.focus()
    }
    void attempt(
      () => login(user ?? '', password),
      () => {
        sessionRestored()
        // A temporary password cannot save; what is held waits for the new one.
        if (!useAuth.getState().mustChange) void resumeSaves()
        onSignedIn()
      },
    )
  }

  const copy = guest
    ? { heading: 'This demo has reached the end of the road.', body: 'A demo has no password, so it cannot be opened again. Anything not yet saved is lost.' }
    : { heading: errorCopy(errorFromReply(401, null)).heading, body: 'You are signed out. Sign in again, and any change still waiting will be saved.' }

  const notice = failure && (
    <p role="alert" id="session-failure" className="mt-3 flex items-center gap-1.5 text-[13px] text-crit-ink">
      <Icon name="error" className="text-[12px]" />
      {failure}
    </p>
  )

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 p-4">
      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby="session-heading"
        aria-describedby="session-body"
        onKeyDown={(event) => {
          // The app's own shortcuts must not open things behind this.
          event.stopPropagation()
          if (event.key === 'Escape') stopAsking()
          keepTabInside(event, dialogRef.current)
        }}
        className="w-full max-w-[420px] rounded-[var(--radius-panel)] border border-line bg-canvas p-6 text-ink shadow-[0_24px_64px_rgba(0,0,0,0.35)]"
      >
        <h2 id="session-heading" className="text-[18px] font-semibold">
          {copy.heading}
        </h2>
        <p id="session-body" className="mt-2 text-[14px] leading-relaxed text-muted">
          {copy.body}
        </p>

        {guest ? (
          <>
            {notice}
            <div className="mt-5 flex flex-wrap gap-2.5">
              <button type="button" disabled={busy} className={primary} onClick={() => void attempt(startDemo, () => onStartOver('/dashboards'))}>
                Start a new demo
              </button>
              <button type="button" className={secondary} onClick={() => onStartOver('/login')}>
                Go to sign in
              </button>
              <button type="button" className={secondary} onClick={stopAsking}>
                Not now
              </button>
            </div>
          </>
        ) : (
          <form className="mt-4" onSubmit={onSubmit} noValidate>
            <label htmlFor="session-email" className="mb-1.5 block text-[13px] font-medium">
              Email
            </label>
            <input id="session-email" type="email" autoComplete="username" readOnly value={user ?? ''} className={inputClass} />
            <label htmlFor="session-password" className="mt-3 mb-1.5 block text-[13px] font-medium">
              Password
            </label>
            <input
              id="session-password"
              ref={passwordRef}
              type="password"
              autoComplete="current-password"
              value={password}
              aria-invalid={failure ? true : undefined}
              aria-describedby={failure ? 'session-failure' : undefined}
              onChange={(e) => setPassword(e.target.value)}
              className={inputClass}
            />
            {notice}
            <div className="mt-4 flex flex-wrap gap-2.5">
              <button type="submit" disabled={busy} className={primary}>
                Sign in
              </button>
              <button type="button" className={secondary} onClick={stopAsking}>
                Not now
              </button>
            </div>
          </form>
        )}
      </div>
    </div>
  )
}
