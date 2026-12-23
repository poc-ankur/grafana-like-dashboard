/**
 * Opening the restored dashboard opens its project too, once, on first load —
 * the same rule the dashboard switcher applies on every switch.
 */

import { useEffect, useRef } from "react";
import { useDashboard } from "../data/dashboardsStore";
import { useScope } from "../../../shared/scope/scopeStore";
import { getFleet } from "../../../shared/catalog/fleet";

/**
 * On first load, open the restored dashboard's project — unless the URL named
 * a project, which always wins (a shared link must show what was shared).
 *
 * Whether the URL named one is read during the first render, not in the
 * effect: useUrlSync writes ?fleet=<current> on mount, and hydration finishes
 * later, so by the time this effect runs the URL always has a fleet in it —
 * reading it then made every load look like a shared link.
 */
export function useOpenDashboardProject(): void {
  const hydrated = useDashboard((s) => s.hydrated);
  const projectId = useDashboard((s) => s.dashboard.projectId);
  const setFleet = useScope((s) => s.setFleet);
  const done = useRef(false);
  const urlNamedProject = useRef<boolean | null>(null);
  if (urlNamedProject.current === null) {
    urlNamedProject.current = new URLSearchParams(window.location.search).has("fleet");
  }

  useEffect(() => {
    if (!hydrated || done.current) return;
    done.current = true;
    if (urlNamedProject.current) return;
    if (projectId && getFleet(projectId) && useScope.getState().fleetId !== projectId) setFleet(projectId);
  }, [hydrated, projectId, setFleet]);
}
