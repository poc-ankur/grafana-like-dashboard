/** One account and what can be done to it. Anything that takes something away is
 *  confirmed in place; a delete by typing the address, as it cannot be undone. */

import { useEffect, useRef, useState, type FormEvent, type KeyboardEvent } from "react";
import type { Account, Status } from "../data/accounts";
import { button, input } from "./styles";

const STATUS: Record<Status, string> = { active: "Active", disabled: "Disabled", password_not_set: "Password not set yet" };

export type AccountAction = "role" | "reset" | "disable" | "enable" | "delete";

interface AccountRowProps {
  account: Account;
  /** The signed-in admin's own: another admin has to change it. */
  own: boolean;
  busy: boolean;
  onAct: (account: Account, action: AccountAction) => Promise<void>;
}

export function AccountRow({ account, own, busy, onAct }: AccountRowProps) {
  const [confirming, setConfirming] = useState<Exclude<AccountAction, "enable"> | null>(null);
  const [typed, setTyped] = useState("");
  const triggers = useRef<Partial<Record<AccountAction, HTMLButtonElement | null>>>({});
  const returnTo = useRef<AccountAction | null>(null);
  const matches = typed.trim().toLowerCase() === account.email;

  // Focus goes back to the button that opened the confirmation.
  useEffect(() => {
    if (confirming || !returnTo.current) return;
    triggers.current[returnTo.current]?.focus();
    returnTo.current = null;
  }, [confirming]);

  function open(action: Exclude<AccountAction, "enable">) {
    setTyped("");
    setConfirming(action);
  }

  function close() {
    returnTo.current = confirming;
    setConfirming(null);
  }

  async function confirm(action: AccountAction) {
    await onAct(account, action);
    close();
  }

  function onKeyDown(event: KeyboardEvent) {
    if (event.key === "Escape") close();
  }

  function onDelete(event: FormEvent) {
    event.preventDefault();
    if (!busy && matches) void confirm("delete");
  }

  const trigger = (action: Exclude<AccountAction, "enable">, text: string, label: string) => (
    <button
      type="button"
      ref={(el) => {
        triggers.current[action] = el;
      }}
      disabled={busy}
      className={button}
      aria-label={label}
      onClick={() => open(action)}
    >
      {text}
    </button>
  );

  const roleText = account.admin ? "Make user" : "Make admin";
  const warning = {
    role: account.admin ? "They can no longer manage users." : "They will be able to manage all users.",
    reset: "This signs them out.",
    disable: "They are signed out and cannot sign in.",
  };
  const confirmText = { role: "Confirm role change", reset: "Confirm reset", disable: "Confirm disable" };

  return (
    <li className="flex flex-wrap items-center gap-3 px-4 py-3">
      <span className="min-w-0 flex-1 basis-[220px]">
        <span className="block truncate text-[14px] text-ink" title={account.email}>
          {account.email}
        </span>
        <span className="block text-[12px] text-muted">
          {account.admin ? "Admin" : "User"} · {STATUS[account.status]} · created {new Date(account.createdAt).toLocaleDateString()}
        </span>
      </span>
      {own ? (
        <span className="text-[13px] text-muted">You</span>
      ) : confirming === "delete" ? (
        <form onSubmit={onDelete} onKeyDown={onKeyDown} noValidate className="flex w-full flex-wrap items-end gap-2">
          <span className="min-w-[220px] flex-1">
            <label htmlFor={`delete-${account.id}`} className="mb-1.5 block text-[13px] text-ink">
              This cannot be undone. Type {account.email} to delete it.
            </label>
            <input id={`delete-${account.id}`} autoFocus autoComplete="off" value={typed} onChange={(e) => setTyped(e.target.value)} className={input} />
          </span>
          <button type="submit" disabled={busy || !matches} className={button}>
            Delete user
          </button>
          <button type="button" className={button} onClick={close}>
            Cancel
          </button>
        </form>
      ) : confirming ? (
        // Keyed apart, or React would reuse the pressed button as Cancel.
        <span key="confirm" role="group" aria-label={`Confirm for ${account.email}`} onKeyDown={onKeyDown} className="flex flex-wrap items-center gap-2">
          <span className="text-[13px] text-muted">{warning[confirming]}</span>
          <button type="button" autoFocus disabled={busy} className={button} onClick={() => void confirm(confirming)}>
            {confirmText[confirming]}
          </button>
          <button type="button" className={button} onClick={close}>
            Cancel
          </button>
        </span>
      ) : (
        <span key="actions" className="flex flex-wrap items-center gap-2">
          {trigger("role", roleText, `${roleText}: ${account.email}`)}
          {trigger("reset", "Reset password", `Reset password for ${account.email}`)}
          {account.status === "disabled" ? (
            <button type="button" disabled={busy} className={button} aria-label={`Enable ${account.email}`} onClick={() => void onAct(account, "enable")}>
              Enable
            </button>
          ) : (
            trigger("disable", "Disable", `Disable ${account.email}`)
          )}
          {trigger("delete", "Delete", `Delete ${account.email}`)}
        </span>
      )}
    </li>
  );
}
