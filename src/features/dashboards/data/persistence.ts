/**
 * Where the dashboard lives between visits: IndexedDB, through idb-keyval.
 *
 * Best-effort by design: a private window with IndexedDB disabled should still
 * be able to use the dashboard for the session, so a failed write is swallowed
 * for the dashboard itself. The backup is the exception, because it decides
 * whether a damaged copy may be replaced, so `saveBackup` reports its outcome.
 */

import { get as idbGet, set as idbSet } from "idb-keyval";
import type { Dashboard } from "../domain/panelSpec";
import { SCHEMA_VERSION } from "./migrate";

export const STORE_KEY = "byteprism.dashboard";
/** Where the original goes when a saved dashboard could not be read as it was.
 *  Only the latest is kept: it is a safety net for one bad load, not history. */
export const BACKUP_KEY = "byteprism.dashboard.backup";

/** v5 stores every dashboard plus which one is open; v1–v4 stored exactly
 *  one under `dashboard`, which the store folds into the list on load. */
export interface Persisted {
  version: number;
  dashboards?: unknown[];
  activeId?: string;
  dashboard?: unknown;
}

export async function saveBackup(original: unknown): Promise<boolean> {
  try {
    await idbSet(BACKUP_KEY, { savedAt: Date.now(), original });
    return true;
  } catch {
    return false;
  }
}

/** The backup as text for a download, or null when there is none to give. */
export async function readBackup(): Promise<string | null> {
  try {
    const backup = await idbGet(BACKUP_KEY);
    return backup ? JSON.stringify(backup, null, 2) : null;
  } catch {
    return null;
  }
}

export function persist(dashboards: Dashboard[], activeId: string): void {
  const payload: Persisted = { version: SCHEMA_VERSION, dashboards, activeId };
  // Persistence is best-effort. A private window with IndexedDB disabled
  // should still be able to use the dashboard for the session — and where
  // IndexedDB is missing outright, idb-keyval throws synchronously rather than
  // rejecting, so both paths are caught. Uncaught, that throw aborted the
  // caller midway: switching dashboards never reached the project switch.
  try {
    void idbSet(STORE_KEY, payload).catch(() => {});
  } catch {
    // As above.
  }
}
