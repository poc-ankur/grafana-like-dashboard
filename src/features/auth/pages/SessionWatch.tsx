/**
 * Ends the session on screen when it ends on the server. Readings are public, so
 * nothing would fail by itself: an abandoned screen would go on showing them.
 *
 * "Activity" is a person at the keyboard, pointer or screen, never the panels
 * refreshing. The server is told at most once a minute.
 */

import { useEffect } from "react";
import { useAuth } from "../data/authStore";

export const ACTIVITY_PING_MS = 60_000;
export const CHECK_MS = 15_000;

const INPUT_EVENTS = ["pointerdown", "pointermove", "keydown", "wheel", "touchstart"] as const;

export function SessionWatch() {
  useEffect(() => {
    let pingedAt = Date.now();
    const onInput = () => {
      if (Date.now() - pingedAt < ACTIVITY_PING_MS) return;
      pingedAt = Date.now();
      void useAuth.getState().stillHere();
    };
    const check = () => {
      const { endsAt, confirmSession } = useAuth.getState();
      // Another tab may have been in use: the server has the last word.
      if (endsAt !== null && Date.now() >= endsAt) void confirmSession();
    };
    const timer = window.setInterval(check, CHECK_MS);
    for (const name of INPUT_EVENTS) window.addEventListener(name, onInput, { passive: true, capture: true });
    // A laptop lid or a background tab can hold timers back.
    document.addEventListener("visibilitychange", check);
    return () => {
      window.clearInterval(timer);
      for (const name of INPUT_EVENTS) window.removeEventListener(name, onInput, { capture: true });
      document.removeEventListener("visibilitychange", check);
    };
  }, []);
  return null;
}
