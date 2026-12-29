/** Accounts, for the admin. There is no email service, so a new or reset account
 *  gets a temporary password, shown once for the admin to pass on. */

import { useCallback, useEffect, useState } from "react";
import {
  addAccount,
  deleteAccount,
  fetchAccounts,
  fetchHistory,
  resetAccountPassword,
  setAccountDisabled,
  setAccountRole,
  type Account,
  type AdminEvent,
  type Listing,
  type Role,
} from "../data/accounts";
import { useAuth } from "../data/authStore";
import { AccountRow, type AccountAction } from "./AccountRow";
import { AddUserForm } from "./AddUserForm";
import { AdminHistory } from "./AdminHistory";
import { GuestList } from "./GuestList";
import { TemporaryPassword } from "./TemporaryPassword";
import { input } from "./styles";

export function UsersPage() {
  const admin = useAuth((s) => s.admin);

  return (
    <section aria-labelledby="users-heading" className="max-w-[860px] px-5 py-4">
      <h1 id="users-heading" className="text-[22px] font-semibold text-ink">
        Users
      </h1>
      {admin ? <Accounts /> : <p className="mt-2 text-[14px] text-muted">Only an admin can manage users.</p>}
    </section>
  );
}

function Accounts() {
  const me = useAuth((s) => s.user);
  const [listing, setListing] = useState<Listing | null>(null);
  const accounts = listing?.accounts ?? null;
  const [listProblem, setListProblem] = useState<string | null>(null);
  const [events, setEvents] = useState<AdminEvent[] | null>(null);
  const [historyProblem, setHistoryProblem] = useState<string | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [temporary, setTemporary] = useState<{ email: string; password: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const [search, setSearch] = useState("");

  const loadAccounts = useCallback(
    () =>
      fetchAccounts().then((reply) => {
        if ("problem" in reply) return setListProblem(reply.problem);
        setListProblem(null);
        setListing(reply);
      }),
    [],
  );
  const loadHistory = useCallback(
    () =>
      fetchHistory().then((reply) => {
        if ("problem" in reply) return setHistoryProblem(reply.problem);
        setHistoryProblem(null);
        setEvents(reply.events);
      }),
    [],
  );
  useEffect(() => {
    void loadAccounts();
    void loadHistory();
  }, [loadAccounts, loadHistory]);

  /** Runs one action, then reads both lists again whatever came of it: a refusal
   *  usually means they are out of date. Resolves true when it worked. */
  async function run<T extends object>(action: () => Promise<T | { problem: string }>, done: (reply: T) => void): Promise<boolean> {
    setBusy(true);
    setProblem(null);
    setNotice(null);
    setTemporary(null);
    const reply = await action();
    const failed = "problem" in reply;
    if (failed) setProblem(reply.problem);
    else done(reply);
    await Promise.all([loadAccounts(), loadHistory()]);
    setBusy(false);
    return !failed;
  }

  const add = (email: string, role: Role) =>
    run(
      () => addAccount(email, role),
      ({ password }) => setTemporary({ email: email.toLowerCase(), password }),
    );

  async function act(account: Account, action: AccountAction) {
    const { id, email } = account;
    if (action === "reset") {
      await run(
        () => resetAccountPassword(id),
        ({ password }) => setTemporary({ email, password }),
      );
      return;
    }
    const change = {
      role: { call: () => setAccountRole(id, account.admin ? "user" : "admin"), said: `${email} is now ${account.admin ? "a user" : "an admin"}.` },
      disable: { call: () => setAccountDisabled(id, true), said: `${email} is disabled.` },
      enable: { call: () => setAccountDisabled(id, false), said: `${email} is enabled.` },
      delete: { call: () => deleteAccount(id), said: `${email} was deleted.` },
    }[action];
    await run(change.call, () => setNotice(change.said));
  }

  const wanted = search.trim().toLowerCase();
  const shown = accounts?.filter((a) => a.email.includes(wanted)) ?? [];

  return (
    <>
      <AddUserForm busy={busy} onAdd={add} />
      {problem && (
        <p role="alert" className="mt-3 text-[13px] text-crit-ink">
          {problem}
        </p>
      )}
      {temporary && <TemporaryPassword key={temporary.password} {...temporary} />}
      {notice && (
        <p role="status" className="mt-3 text-[13px] text-ink">
          {notice}
        </p>
      )}

      <h2 className="mt-6 text-[16px] font-semibold text-ink">Accounts</h2>
      {listProblem && (
        <p role="alert" className="mt-2 text-[13px] text-crit-ink">
          {accounts ? "The list could not be refreshed. " : ""}
          {listProblem}{" "}
          <button type="button" className="underline" onClick={() => void loadAccounts()}>
            Try again
          </button>
        </p>
      )}
      {!accounts && !listProblem && (
        <p role="status" className="mt-2 text-[14px] text-muted">
          Loading users…
        </p>
      )}
      {accounts && (
        <>
          <label htmlFor="user-search" className="mt-2 mb-1.5 block text-[13px] font-medium text-ink">
            Search users
          </label>
          <input id="user-search" type="search" value={search} onChange={(e) => setSearch(e.target.value)} className={input} />
          {shown.length === 0 ? (
            <p role="status" className="mt-3 text-[14px] text-muted">
              {accounts.length === 0 ? "No users yet." : `No user matches “${search.trim()}”.`}
            </p>
          ) : (
            <ul aria-label="Accounts" className="mt-3 divide-y divide-line rounded-[var(--radius-panel)] border border-line bg-surface">
              {shown.map((account) => (
                <AccountRow key={account.id} account={account} own={account.email === me} busy={busy} onAct={act} />
              ))}
            </ul>
          )}
        </>
      )}

      {listing && <GuestList listing={listing} wanted={wanted} />}

      <AdminHistory events={events} problem={historyProblem} onRetry={() => void loadHistory()} />
    </>
  );
}
