/**
 * Who is signed in. The session itself is an HttpOnly cookie the page cannot
 * read; this holds only what the server says about it.
 */

import { create } from 'zustand'
import type { ApiError } from '../../../shared/api/apiError'
import { errorLine } from '../../../shared/api/errorCopy'
import { request } from '../../../shared/api/request'
import { sessionExpired } from '../../../shared/api/sessionStatus'
import { setServerClock } from '../../../shared/time'

export interface SessionUser {
  id: string
  email: string
  guest: boolean
  admin: boolean
  /** Has a temporary password, so may only replace it or sign out. */
  mustChangePassword: boolean
}

interface SessionReply {
  user: SessionUser | null
  /** How long the session has left if nobody uses the app. */
  endsInMs: number
}

interface AuthState {
  /** What to call the signed-in user, or null when signed out. */
  user: string | null
  /** A temporary demo workspace, deleted after a week. */
  guest: boolean
  /** May manage other accounts. The server checks too. */
  admin: boolean
  /** Signed in with a temporary password that still has to be replaced. */
  mustChange: boolean
  /** When the session ends if left alone, or null without one. */
  endsAt: number | null
  /** 'checking' until the server has said who this is. */
  status: 'checking' | 'ready' | 'unreachable'
  /** Why it is unreachable. */
  problem: ApiError | null
  restore: () => Promise<void>
  /** Each resolves to null on success, or to the sentence to show. */
  login: (email: string, password: string) => Promise<string | null>
  startDemo: () => Promise<string | null>
  changePassword: (current: string, next: string) => Promise<string | null>
  /** Someone is using the app: keeps the session from idling out. */
  stillHere: () => Promise<void>
  /** Asks whether the session has ended, without counting as use. */
  confirmSession: () => Promise<void>
  /** False when the server did not end the session, which is then still open. */
  logout: () => Promise<boolean>
}

/** The server words what is wrong with an email or password. The rest is ours. */
const SERVER_WORDS = new Set(['invalid', 'wrong_credentials', 'disabled'])

function refusal(error: ApiError): string {
  if (error.serverText && error.code && SERVER_WORDS.has(error.code)) return error.serverText
  return error.kind === 'too-many' ? 'Too many attempts. Wait a few minutes and try again.' : errorLine(error)
}

const nameOf = (user: SessionUser | null) => (user ? (user.guest ? 'Demo guest' : user.email) : null)

const endsAt = (reply: SessionReply) => (reply.user ? Date.now() + reply.endsInMs : null)

export const useAuth = create<AuthState>((set, get) => {
  /** Signing in or out makes an earlier, slower "who am I" out of date. */
  let changes = 0

  async function enter(action: 'login' | 'guest', body?: object): Promise<string | null> {
    const reply = await request<SessionReply & { user: SessionUser }>(`/api/auth?action=${action}`, { method: 'POST', body })
    if (!reply.ok) return refusal(reply.error)
    changes++
    const { user } = reply.data
    set({ user: nameOf(user), guest: user.guest, admin: user.admin, mustChange: user.mustChangePassword ?? false, endsAt: endsAt(reply.data), status: 'ready', problem: null })
    return null
  }

  return {
    user: null,
    guest: false,
    admin: false,
    mustChange: false,
    endsAt: null,
    status: 'checking',
    problem: null,
    restore: async () => {
      set({ status: 'checking' })
      const asked = changes
      const reply = await request<SessionReply & { serverNow: number }>('/api/auth')
      if (reply.ok) setServerClock(reply.data.serverNow)
      if (asked !== changes) return
      if (!reply.ok) return set({ status: 'unreachable', problem: reply.error })
      const { user } = reply.data
      set({ user: nameOf(user), guest: user?.guest ?? false, admin: user?.admin ?? false, mustChange: user?.mustChangePassword ?? false, endsAt: endsAt(reply.data), status: 'ready', problem: null })
    },
    login: (email, password) => enter('login', { email, password }),
    startDemo: () => enter('guest'),
    changePassword: async (current, next) => {
      const reply = await request('/api/auth?action=password', { method: 'POST', body: { current, next } })
      if (!reply.ok) return refusal(reply.error)
      set({ mustChange: false })
      return null
    },
    stillHere: async () => {
      if (!get().user) return
      // A session already over is reported by request() itself.
      const reply = await request<SessionReply>('/api/auth?action=activity', { method: 'POST' })
      if (reply.ok) set({ endsAt: endsAt(reply.data) })
    },
    confirmSession: async () => {
      const reply = await request<SessionReply>('/api/auth')
      if (!reply.ok) return
      // The name stays: the dialog asks that person to sign in again.
      if (!reply.data.user) {
        set({ endsAt: null })
        return sessionExpired()
      }
      set({ endsAt: endsAt(reply.data) })
    },
    logout: async () => {
      changes++
      const reply = await request('/api/auth?action=logout', { method: 'POST' })
      if (!reply.ok) return false
      set({ user: null, admin: false, mustChange: false, endsAt: null })
      return true
    },
  }
})
