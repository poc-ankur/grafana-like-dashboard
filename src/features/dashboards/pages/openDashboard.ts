/**
 * Opening a dashboard opens the project it was built for — one rule, shared
 * by every way in (the switcher, the command palette), so they cannot drift.
 *
 * The project id comes from storage, so it is checked against the catalog
 * before it reaches the scope: an unknown one would strand every panel on
 * "no devices match" while the scope bar shows a project that does not exist.
 */

import { getFleet } from "../../../shared/catalog/fleet";
import { useDashboard } from "../data/dashboardsStore";
import { useScope } from "../../../shared/scope/scopeStore";

export function openDashboard(id: string): void {
  const dashboard = useDashboard.getState().dashboards.find((d) => d.id === id);
  if (!dashboard) return;
  useDashboard.getState().selectDashboard(id);
  if (dashboard.projectId && getFleet(dashboard.projectId)) useScope.getState().setFleet(dashboard.projectId);
}
