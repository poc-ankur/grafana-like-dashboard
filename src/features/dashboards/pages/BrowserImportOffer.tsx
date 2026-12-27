/**
 * Earlier versions kept dashboards in this browser only. They are offered to the
 * account once, and removed here only after the server has them in full.
 */

import { del, get } from "idb-keyval";
import { useEffect, useState } from "react";
import { useDashboard } from "../data/dashboardsStore";
import { STORE_KEY, type Persisted } from "../data/persistence";

export function BrowserImportOffer() {
  const hydrated = useDashboard((s) => s.hydrated);
  const importDashboards = useDashboard((s) => s.importDashboards);
  const [found, setFound] = useState<Persisted | null>(null);
  const [state, setState] = useState<"offer" | "saving" | "failed">("offer");

  useEffect(() => {
    let current = true;
    // No IndexedDB means there is nothing to offer.
    void Promise.resolve()
      .then(() => get<Persisted>(STORE_KEY))
      .then((stored) => current && stored && setFound(stored))
      .catch(() => {});
    return () => {
      current = false;
    };
  }, []);

  if (!hydrated || !found) return null;

  async function add() {
    setState("saving");
    try {
      if (await importDashboards(found!)) await del(STORE_KEY).catch(() => {});
      setFound(null);
    } catch {
      setState("failed");
    }
  }

  return (
    <div className="px-5 pt-4">
      <div role="status" className="flex flex-wrap items-center gap-x-3 gap-y-2 rounded-[var(--radius-control)] border border-line-strong bg-accent-weak px-3.5 py-2.5 text-[13px] text-ink">
        <p className="min-w-0 flex-1">
          {state === "failed"
            ? "Those dashboards could not be saved to your account. They are still in this browser."
            : "Dashboards saved in this browser by an earlier version were found."}
        </p>
        <button
          type="button"
          disabled={state === "saving"}
          onClick={() => void add()}
          className="min-h-[32px] rounded-[var(--radius-control)] border border-line-strong bg-surface px-2.5 text-[13px] font-medium hover:bg-sunken"
        >
          Add them to my account
        </button>
        <button type="button" onClick={() => setFound(null)} className="min-h-[32px] rounded-[var(--radius-control)] px-2.5 text-[13px] text-muted hover:text-ink">
          Not now
        </button>
      </div>
    </div>
  );
}
