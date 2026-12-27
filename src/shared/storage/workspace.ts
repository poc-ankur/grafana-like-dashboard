/**
 * The signed-in user's saved documents, on the server: get and set by key.
 *
 * Every save names the revision it started from, so a second tab cannot silently
 * overwrite the first. A document that could not be read is never written: the
 * app is then holding a starter copy, and saving that would destroy the real one.
 *
 * A save refused because the session ended is held, and sent once the same user
 * has signed in again (resumeSaves).
 */

import { create } from "zustand";
import { ApiFailure, type ApiError } from "../api/apiError";
import { request } from "../api/request";
import { sessionRestored } from "../api/sessionStatus";

const KINDS: Record<string, string> = {
  "byteprism.dashboard": "dashboards",
  "byteprism.dashboard.backup": "dashboards-backup",
  "byteprism.assistant": "conversations",
  "byteprism.preferences": "preferences",
};

export interface SaveProblem {
  /** "unread": the stored copy was never read, so it is not written over. */
  type: "failed" | "conflict" | "signed-out" | "unread";
  error: ApiError | null;
}

/** By document, so that saving one does not hide that another was not saved. */
export const useSaveStatus = create<{ problems: Partial<Record<string, SaveProblem>> }>(() => ({ problems: {} }));

/** What to tell the user about their own work. An ended session is said by the
 *  sign-in dialog, and a preference or a backup by whoever saved it. */
export function workProblem({ problems }: { problems: Partial<Record<string, SaveProblem>> }): SaveProblem | null {
  const work = [problems.dashboards, problems.conversations].filter((p) => p !== undefined && p.type !== "signed-out");
  return work.find((p) => p?.type === "conflict") ?? work[0] ?? null;
}

function setProblem(kind: string, problem: SaveProblem | undefined): void {
  const { problems } = useSaveStatus.getState();
  if (problems[kind] !== problem) useSaveStatus.setState({ problems: { ...problems, [kind]: problem } });
}

interface State {
  /** Unknown until the document has been read. */
  revision: number | null;
  /** The newest value not yet sent: only it is worth sending. */
  next: { value: unknown; hold: boolean } | null;
  saving: Promise<void> | null;
}

const states = new Map<string, State>();

function stateOf(kind: string): State {
  let state = states.get(kind);
  if (!state) states.set(kind, (state = { revision: null, next: null, saving: null }));
  return state;
}

function kindOf(key: string): string {
  const kind = KINDS[key];
  if (!kind) throw new Error(`Unknown document "${key}"`);
  return kind;
}

/** For signing out, and for tests. */
export function resetWorkspace(): void {
  states.clear();
  useSaveStatus.setState({ problems: {} });
}

/** The stored document, or undefined when there is none. Rejects if it cannot be read. */
export async function get(key: string): Promise<unknown> {
  const kind = kindOf(key);
  const read = await request<{ data: unknown; revision: number }>(`/api/workspace?kind=${kind}`);
  if (!read.ok) throw new ApiFailure(`Could not read ${kind}`, read.error);
  stateOf(kind).revision = read.data.revision;
  return read.data.data ?? undefined;
}

async function send(kind: string, state: State): Promise<void> {
  while (state.next) {
    const { value, hold } = state.next;
    state.next = null;
    // The backup is only ever written over, never read first.
    if (state.revision === null && kind === "dashboards-backup") await get("byteprism.dashboard.backup");
    if (state.revision === null) {
      setProblem(kind, { type: "unread", error: null });
      throw new Error(`${kind} was never read, so it is not overwritten`);
    }
    const saved = await request<{ revision: number }>(`/api/workspace?kind=${kind}`, {
      method: "PUT",
      body: { data: value, baseRevision: state.revision },
      keepalive: true,
    });
    if (!saved.ok) {
      const { error } = saved;
      const signedOut = error.kind === "signed-out";
      // A newer value may have arrived meanwhile; it is the one to keep.
      if (signedOut && hold) state.next ??= { value, hold };
      setProblem(kind, { type: signedOut ? "signed-out" : error.kind === "conflict" ? "conflict" : "failed", error });
      throw new ApiFailure(`Could not save ${kind}`, error);
    }
    state.revision = saved.data.revision;
    setProblem(kind, undefined);
    // Signed in again from another tab.
    sessionRestored();
  }
}

function flush(kind: string, state: State): Promise<void> {
  state.saving ??= send(kind, state)
    .catch((error: unknown) => {
      // Only a save waiting for a sign-in is kept.
      if (useSaveStatus.getState().problems[kind]?.type !== "signed-out") state.next = null;
      throw error;
    })
    .finally(() => {
      state.saving = null;
    });
  return state.saving;
}

/** Sends what was held when the session ended. Call it once signed in again. */
export async function resumeSaves(): Promise<void> {
  const held = [...states].filter(([, state]) => state.next && !state.saving);
  // Each failure is recorded for the user as it happens.
  await Promise.allSettled(held.map(([kind, state]) => flush(kind, state)));
}

/** Resolves once this value, or a newer one, is stored. Pass `hold: false` when
 *  the caller undoes or repeats a failed save itself. */
export function set(key: string, value: unknown, { hold = true } = {}): Promise<void> {
  const kind = kindOf(key);
  const state = stateOf(kind);
  state.next = { value, hold };
  return flush(kind, state);
}
