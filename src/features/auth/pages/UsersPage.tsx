/** Accounts, for the admin. There is no email service, so a reset shows a
 *  temporary password once for the admin to pass on. */

import { useCallback, useEffect, useState } from "react";
import { fetchAccounts, resetAccountPassword, type Account } from "../data/accounts";
import { useAuth } from "../data/authStore";

const button = "min-h-[36px] rounded-[var(--radius-control)] border border-line-strong bg-surface px-3 text-[13px] font-medium text-ink hover:bg-sunken disabled:opacity-60";

export function UsersPage() {
  const admin = useAuth((s) => s.admin);
  const me = useAuth((s) => s.user);
  const [accounts, setAccounts] = useState<Account[] | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const [confirming, setConfirming] = useState<string | null>(null);
  const [temporary, setTemporary] = useState<{ email: string; password: string } | null>(null);
  const [busy, setBusy] = useState(false);

  const load = useCallback(
    () =>
      fetchAccounts().then((reply) => {
        if ("problem" in reply) setProblem(reply.problem);
        else setAccounts(reply.accounts);
      }),
    [],
  );
  useEffect(() => {
    if (admin) void load();
  }, [admin, load]);

  async function reset(account: Account) {
    setBusy(true);
    setProblem(null);
    setTemporary(null);
    const reply = await resetAccountPassword(account.id);
    setBusy(false);
    setConfirming(null);
    if ("problem" in reply) setProblem(reply.problem);
    else setTemporary({ email: account.email, password: reply.password });
  }

  return (
    <section aria-labelledby="users-heading" className="max-w-[720px] px-5 py-4">
      <h1 id="users-heading" className="text-[22px] font-semibold text-ink">
        Users
      </h1>
      {!admin ? (
        <p className="mt-2 text-[14px] text-muted">Only an admin can manage users.</p>
      ) : (
        <>
          {problem && (
            <p role="alert" className="mt-3 text-[13px] text-crit-ink">
              {problem}{" "}
              <button type="button" className="underline" onClick={() => {
                  setProblem(null);
                  void load();
                }}>
                Try again
              </button>
            </p>
          )}
          {temporary && (
            <p role="status" className="mt-3 rounded-[var(--radius-control)] bg-accent-weak p-3 text-[14px] text-ink">
              Temporary password for {temporary.email}: <code className="font-mono font-semibold select-all">{temporary.password}</code>. It is shown only once.
            </p>
          )}
          {!accounts && !problem && (
            <p role="status" className="mt-3 text-[14px] text-muted">
              Loading users…
            </p>
          )}
          {accounts && (
            <ul className="mt-4 divide-y divide-line rounded-[var(--radius-panel)] border border-line bg-surface">
              {accounts.map((account) => (
                <li key={account.id} className="flex flex-wrap items-center gap-3 px-4 py-3">
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-[14px] text-ink">{account.email}</span>
                    <span className="block text-[12px] text-muted">
                      {account.admin ? "Admin" : "User"} · created {new Date(account.createdAt).toLocaleDateString()}
                    </span>
                  </span>
                  {account.email === me ? (
                    <span className="text-[13px] text-muted">You</span>
                  ) : confirming === account.id ? (
                    <span className="flex flex-wrap items-center gap-2">
                      <span className="text-[13px] text-muted">This signs them out.</span>
                      <button type="button" disabled={busy} className={button} onClick={() => void reset(account)}>
                        Confirm reset
                      </button>
                      <button type="button" className={button} onClick={() => setConfirming(null)}>
                        Cancel
                      </button>
                    </span>
                  ) : (
                    <button type="button" className={button} aria-label={`Reset password for ${account.email}`} onClick={() => setConfirming(account.id)}>
                      Reset password
                    </button>
                  )}
                </li>
              ))}
            </ul>
          )}
        </>
      )}
    </section>
  );
}
