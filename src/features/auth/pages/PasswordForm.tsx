/** Replacing your own password. The server repeats every check made here. */

import { useRef, useState, type FormEvent } from "react";
import { useAuth } from "../data/authStore";
import { validatePasswordChange, type PasswordErrors } from "../domain/signIn";
import { input, primaryButton } from "./styles";

const EMPTY = { current: "", next: "", repeat: "" };

interface PasswordFormProps {
  /** "Temporary" when the one being replaced was given out by an admin. */
  currentLabel: string;
  submitLabel: string;
  onChanged: () => void;
}

export function PasswordForm({ currentLabel, submitLabel, onChanged }: PasswordFormProps) {
  const changePassword = useAuth((s) => s.changePassword);
  const [values, setValues] = useState(EMPTY);
  const [errors, setErrors] = useState<PasswordErrors>({});
  const [failure, setFailure] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const inputs = useRef<Partial<Record<keyof typeof EMPTY, HTMLInputElement | null>>>({});

  const fields = [
    { key: "current", label: currentLabel, autoComplete: "current-password" },
    { key: "next", label: "New password", autoComplete: "new-password" },
    { key: "repeat", label: "Repeat new password", autoComplete: "new-password" },
  ] as const;

  async function onSubmit(event: FormEvent) {
    event.preventDefault();
    if (busy) return;
    const found = validatePasswordChange(values.current, values.next, values.repeat);
    setErrors(found);
    setFailure(null);
    const first = fields.find((f) => found[f.key]);
    if (first) return inputs.current[first.key]?.focus();
    setBusy(true);
    const problem = await changePassword(values.current, values.next);
    setBusy(false);
    if (problem) return setFailure(problem);
    setValues(EMPTY);
    onChanged();
  }

  return (
    <form onSubmit={(e) => void onSubmit(e)} noValidate>
      {fields.map(({ key, label, autoComplete }) => (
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
            className={input}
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
      <button type="submit" disabled={busy} className={`mt-4 ${primaryButton}`}>
        {submitLabel}
      </button>
    </form>
  );
}
