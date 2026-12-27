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

/** New passwords only; the server applies the same rule. */
export const MIN_PASSWORD = 8

export interface FieldErrors {
  email?: string
  password?: string
}

/** Per-field validation, so each message sits next to (and is announced with)
 *  the field it is about, rather than one line covering both. */
export function validateSignIn(email: string, password: string, creating = false): FieldErrors {
  const errors: FieldErrors = {}
  const trimmed = email.trim()
  if (!trimmed) errors.email = 'Enter your email.'
  else if (!EMAIL_RE.test(trimmed)) errors.email = 'Enter a valid email address.'
  if (!password.trim()) errors.password = 'Enter your password.'
  else if (creating && password.length < MIN_PASSWORD) errors.password = `Use at least ${MIN_PASSWORD} characters.`
  return errors
}

export interface PasswordErrors {
  current?: string
  next?: string
  repeat?: string
}

export function validatePasswordChange(current: string, next: string, repeat: string): PasswordErrors {
  const errors: PasswordErrors = {}
  if (!current) errors.current = 'Enter your current password.'
  if (next.length < MIN_PASSWORD) errors.next = `Use at least ${MIN_PASSWORD} characters.`
  else if (next === current) errors.next = 'Choose a password different from the current one.'
  if (repeat !== next) errors.repeat = 'The two new passwords do not match.'
  return errors
}
