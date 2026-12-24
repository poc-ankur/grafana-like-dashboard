/**
 * Dashboard switcher.
 *
 * A native select, like every other scope control, so it keeps type-ahead and
 * its accessible role. Opening a dashboard also opens the project it was built
 * for: a Truck Operations dashboard read against a scooter project would be a
 * page of "never reported" panels, which is honest but useless as a default.
 * The user can still change project afterwards.
 */

import { helpTarget } from "../../../shared/help/targets";
import { Select } from "../../../shared/ui/Select";
import { useDashboard } from "../data/dashboardsStore";
import { openDashboard } from "./openDashboard";

export function DashboardSwitcher() {
  const dashboards = useDashboard((s) => s.dashboards);
  const activeId = useDashboard((s) => s.activeId);

  return (
    <>
      <label className="sr-only" htmlFor="dashboard-switcher">
        Dashboard
      </label>
      <Select
        id="dashboard-switcher"
        {...helpTarget("dashboard")}
        value={activeId}
        onChange={(e) => openDashboard(e.target.value)}
      >
        {dashboards.map((d) => (
          <option key={d.id} value={d.id}>
            {d.name}
          </option>
        ))}
      </Select>
    </>
  );
}
