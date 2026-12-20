/**
 * URL synchronisation for the active Dashboards view style.
 *
 * Mirrors features/scope/useUrlSync.ts's own read-once-then-write-on-change
 * shape, kept as a separate hook because this is app-wide UI state (which of
 * the four layout styles is showing), not scope — but it writes into the
 * same query string, so it starts from the URL's current params rather than
 * an empty set, the same way scope's own write effect does, or the two would
 * erase each other's key on every change.
 */

import { useEffect, useRef } from "react";
import { useUi } from "./uiStore";
import { DASH_VIEWS, type DashView } from "../features/dashboards/domain/panelSpec";

export function readDashViewFromUrl(): DashView | undefined {
  const params = new URLSearchParams(window.location.search);
  const view = params.get("view");
  // An unknown value (a stale link, a typo) is dropped rather than adopted —
  // better to land on the current or default style than on a view that does
  // not exist.
  return view && (DASH_VIEWS as readonly string[]).includes(view) ? (view as DashView) : undefined;
}

export function useDashViewUrlSync(): void {
  const dashView = useUi((s) => s.dashView);
  const setDashView = useUi((s) => s.setDashView);
  const applied = useRef(false);

  useEffect(() => {
    if (applied.current) return;
    applied.current = true;
    const fromUrl = readDashViewFromUrl();
    if (fromUrl) setDashView(fromUrl);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (!applied.current) return;
    const params = new URLSearchParams(window.location.search);
    params.set("view", dashView);
    const next = `${window.location.pathname}?${params.toString()}`;
    if (next !== `${window.location.pathname}${window.location.search}`) {
      window.history.replaceState(null, "", next);
    }
  }, [dashView]);
}
