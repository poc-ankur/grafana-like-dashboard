/**
 * Where dashboards live between visits: the signed-in user's workspace.
 *
 * A failed save of the dashboards themselves is reported by the workspace and
 * shown to the user. The backup's outcome is returned, because it decides
 * whether a damaged copy may be replaced.
 */

import { get, set } from "../../../shared/storage/workspace";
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
    await set(BACKUP_KEY, { savedAt: Date.now(), original }, { hold: false });
    return true;
  } catch {
    return false;
  }
}

/** The backup as text for a download, or null when there is none to give.
 *  Rejects when that could not be found out, which is not the same as none. */
export async function readBackup(): Promise<string | null> {
  const backup = await get(BACKUP_KEY);
  return backup ? JSON.stringify(backup, null, 2) : null;
}

export function persist(dashboards: Dashboard[], activeId: string): void {
  const payload: Persisted = { version: SCHEMA_VERSION, dashboards, activeId };
  // The workspace records the failure for the user to see.
  void set(STORE_KEY, payload).catch(() => {});
}
