/**
 * Sign-in rules and constants, apart from the page so the page file exports only
 * a component (hot reload needs that) and the rules are testable without a DOM.
 */

/** How long the sign-in hands off: the dark brand column and the form fade into
 *  the canvas — already the app's theme — before the app (and its boot screen)
 *  takes over, so the only change in brightness is the column that is leaving,
 *  and it eases rather than snaps. */
export const HANDOFF_MS = 320

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/

/** The demo identity the one-tap button fills — the same one the e2e suite uses. */
export const DEMO_EMAIL = 'operator@fleet.test'
export const DEMO_PASSWORD = 'demo'

export interface FieldErrors {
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
