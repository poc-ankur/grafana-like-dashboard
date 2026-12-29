/**
 * All a user with a temporary password sees, at any address, until they choose
 * their own. The server refuses their saved work until then (ADR 0012).
 */

import { useState } from "react";
import { BytebeamLogo } from "../../../shared/brand/BytebeamLogo";
import { resumeSaves } from "../../../shared/storage/workspace";
import { useAuth } from "../data/authStore";
import { MIN_PASSWORD } from "../domain/signIn";
import { PasswordForm } from "./PasswordForm";
import { button } from "./styles";

export function ChoosePasswordPage() {
  const user = useAuth((s) => s.user);
  const logout = useAuth((s) => s.logout);
  const [signOutFailed, setSignOutFailed] = useState(false);

  async function signOut() {
    setSignOutFailed(false);
    if (!(await logout())) return setSignOutFailed(true);
    // A fresh page, so nothing of this user's stays in memory for the next.
    window.location.assign("/login");
  }

  return (
    <main className="flex min-h-screen items-center justify-center bg-canvas px-5 py-10 text-ink">
      <section aria-labelledby="choose-heading" className="w-full max-w-[384px]">
        <BytebeamLogo height={36} />
        <h1 id="choose-heading" className="mt-6 text-[24px] leading-tight font-semibold tracking-[-0.01em]">
          Choose your password
        </h1>
        <p className="mt-2 text-[14px] text-muted">
          {user} has a temporary password. Choose your own, at least {MIN_PASSWORD} characters, to carry on.
        </p>
        {/* Anything held for want of a session can be saved now. */}
        <PasswordForm currentLabel="Temporary password" submitLabel="Save and continue" onChanged={() => void resumeSaves()} />
        <button type="button" className={`mt-4 ${button}`} onClick={() => void signOut()}>
          Sign out
        </button>
        {signOutFailed && (
          <p role="alert" className="mt-2 text-[13px] text-crit-ink">
            Could not sign out. You are still signed in; try again.
          </p>
        )}
      </section>
    </main>
  );
}
