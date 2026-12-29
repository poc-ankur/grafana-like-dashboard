/** Creating an account: the only way in, since there is no sign-up. */

import { useRef, useState, type FormEvent } from "react";
import type { Role } from "../data/accounts";
import { validateEmail } from "../domain/signIn";
import { input, primaryButton } from "./styles";

interface AddUserFormProps {
  busy: boolean;
  /** Resolves true when the account was created. */
  onAdd: (email: string, role: Role) => Promise<boolean>;
}

export function AddUserForm({ busy, onAdd }: AddUserFormProps) {
  const [email, setEmail] = useState("");
  const [role, setRole] = useState<Role>("user");
  const [error, setError] = useState<string | null>(null);
  const emailRef = useRef<HTMLInputElement | null>(null);

  async function onSubmit(event: FormEvent) {
    event.preventDefault();
    if (busy) return;
    const found = validateEmail(email) && "Enter a valid email address.";
    setError(found);
    if (found) return emailRef.current?.focus();
    if (!(await onAdd(email.trim(), role))) return;
    setEmail("");
    setRole("user");
  }

  return (
    <form onSubmit={(e) => void onSubmit(e)} noValidate aria-labelledby="add-user-heading" className="mt-4">
      <h2 id="add-user-heading" className="text-[16px] font-semibold text-ink">
        Add user
      </h2>
      <div className="mt-2 flex flex-wrap items-end gap-3">
        <div className="min-w-[220px] flex-1">
          <label htmlFor="add-user-email" className="mb-1.5 block text-[13px] font-medium text-ink">
            Email
          </label>
          <input
            id="add-user-email"
            ref={emailRef}
            type="email"
            autoComplete="off"
            value={email}
            aria-invalid={error ? true : undefined}
            aria-describedby={error ? "add-user-error" : undefined}
            onChange={(e) => {
              setEmail(e.target.value);
              setError(null);
            }}
            className={input}
          />
        </div>
        <div>
          <label htmlFor="add-user-role" className="mb-1.5 block text-[13px] font-medium text-ink">
            Role
          </label>
          <select id="add-user-role" value={role} onChange={(e) => setRole(e.target.value as Role)} className={input}>
            <option value="user">User</option>
            <option value="admin">Admin</option>
          </select>
        </div>
        <button type="submit" disabled={busy} className={primaryButton}>
          Add user
        </button>
      </div>
      {error && (
        <p id="add-user-error" className="mt-1.5 text-[13px] text-crit-ink">
          {error}
        </p>
      )}
    </form>
  );
}
