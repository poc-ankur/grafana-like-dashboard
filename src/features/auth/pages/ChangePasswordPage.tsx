/** A signed-in user's own password. The server repeats every check made here. */

import { useRef, useState, type FormEvent } from "react";
import { useAuth } from "../data/authStore";
import { MIN_PASSWORD, validatePasswordChange, type PasswordErrors } from "../domain/signIn";

const FIELDS = [
  { key: "current", label: "Current password", autoComplete: "current-password" },
  { key: "next", label: "New password", autoComplete: "new-password" },
  { key: "repeat", label: "Repeat new password", autoComplete: "new-password" },
] as const;

const EMPTY = { current: "", next: "", repeat: "" };

export function ChangePasswordPage() {
  const guest = useAuth((s) => s.guest)
  const changePassword = useAuth((s) => s.changePassword);
  const [values, setValues] = useState(EMPTY);
  const [errors, setErrors] = useState<PasswordErrors>({});
  const [failure, setFailure] = useState<string | null>(null);
  const [done, setDone] = useState(false);
  const [busy, setBusy] = useState(false);
  const inputs = useRef<Partial<Record<keyof typeof EMPTY, HTMLInputElement | null>>>({});

  async function onSubmit(event: FormEvent) {
    event.preventDefault();
    if (busy) return;
    const found = validatePasswordChange(values.current, values.next, values.repeat);
    setErrors(found);
    setFailure(null);
    setDone(false);
    const first = FIELDS.find((f) => found[f.key]);
    if (first) return inputs.current[first.key]?.focus();
    setBusy(true);
    const problem = await changePassword(values.current, values.next);
    setBusy(false);
    if (problem) return setFailure(problem);
    setValues(EMPTY);
    setDone(true);
  }

  return (
    <section aria-labelledby="password-heading" className="max-w-[420px] px-5 py-4">
      <h1 id="password-heading" className="text-[22px] font-semibold text-ink">
        Change password
      </h1>
      {guest ? (
        <p className="mt-2 text-[14px] text-muted">A demo has no password. Create an account to have one.</p>
      ) : (
        <form onSubmit={(e) => void onSubmit(e)} noValidate className="mt-2">
          <p className="text-[14px] text-muted">At least {MIN_PASSWORD} characters. Your other sessions are signed out.</p>
          {FIELDS.map(({ key, label, autoComplete }) => (
            <div key={key} className="mt-4">
              <label htmlFor={`password-${key}`} className="mb-1.5 block text-[13px] font-medium text-ink">
                {label}
              </label>
              <input
                id={`password-${key}`}
                ref={(el) => {
                  inputs.current[key] = el;
                }}
                type="password"
                autoComplete={autoComplete}
                value={values[key]}
                aria-invalid={errors[key] ? true : undefined}
                aria-describedby={errors[key] ? `password-${key}-error` : undefined}
                onChange={(e) => {
                  setValues((v) => ({ ...v, [key]: e.target.value }));
                  setErrors((v) => ({ ...v, [key]: undefined }));
                }}
                className="min-h-[44px] w-full rounded-[var(--radius-control)] border border-line-strong bg-surface px-3 text-[14px] text-ink aria-[invalid=true]:border-crit-ink"
              />
              {errors[key] && (
                <p id={`password-${key}-error`} className="mt-1.5 text-[13px] text-crit-ink">
                  {errors[key]}
                </p>
              )}
            </div>
          ))}
          {failure && (
            <p role="alert" className="mt-3 text-[13px] text-crit-ink">
              {failure}
            </p>
          )}
          {done && (
            <p role="status" className="mt-3 text-[13px] text-ink">
              Your password was changed.
            </p>
          )}
          <button type="submit" disabled={busy} className="mt-4 min-h-[44px] rounded-[var(--radius-control)] bg-accent px-4 text-[14px] font-semibold text-accent-ink disabled:opacity-60">
            Change password
          </button>
        </form>
      )}
    </section>
  );
}
