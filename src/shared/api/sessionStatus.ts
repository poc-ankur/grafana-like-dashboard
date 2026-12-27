/**
 * Whether the session ended while the app was open. Several saves can be refused
 * at once, and together they ask the user to sign in once.
 */

import { create } from "zustand";

interface SessionStatus {
  expired: boolean;
  /** The sign-in dialog is up. The user may close it and stay signed out. */
  asking: boolean;
}

export const useSessionStatus = create<SessionStatus>(() => ({ expired: false, asking: false }));

export function sessionExpired(): void {
  if (!useSessionStatus.getState().expired) useSessionStatus.setState({ expired: true, asking: true });
}

export const askToSignIn = (): void => useSessionStatus.setState({ asking: true });
export const stopAsking = (): void => useSessionStatus.setState({ asking: false });

export function sessionRestored(): void {
  if (useSessionStatus.getState().expired) useSessionStatus.setState({ expired: false, asking: false });
}
