/** A signed-in user's own password. */

import { useState } from "react";
import { useAuth } from "../data/authStore";
import { MIN_PASSWORD } from "../domain/signIn";
import { PasswordForm } from "./PasswordForm";

export function ChangePasswordPage() {
  const guest = useAuth((s) => s.guest)
  const [done, setDone] = useState(false);

  return (
    <section aria-labelledby="password-heading" className="max-w-[420px] px-5 py-4">
      <h1 id="password-heading" className="text-[22px] font-semibold text-ink">
        Change password
      </h1>
      {guest ? (
        <p className="mt-2 text-[14px] text-muted">A demo has no password. Ask your admin for an account.</p>
      ) : (
        <div className="mt-2">
          <p className="text-[14px] text-muted">At least {MIN_PASSWORD} characters. Your other sessions are signed out.</p>
          <PasswordForm currentLabel="Current password" submitLabel="Change password" onChanged={() => setDone(true)} />
          {done && (
            <p role="status" className="mt-3 text-[13px] text-ink">
              Your password was changed.
            </p>
          )}
        </div>
      )}
    </section>
  );
}
