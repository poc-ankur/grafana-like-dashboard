/**
 * Dashboard switcher: the page's title, which is also how you change it.
 *
 * The name used to be shown twice, as a heading and again in a select beside it.
 * Here a native select lies unseen over the heading, so the title is drawn like
 * a title, stays the page's H1, and still has the platform picker, type-ahead
 * and accessible role of every other scope control.
 *
 * Opening a dashboard also opens the project it was built for: a Truck
 * Operations dashboard read against a scooter project would be a page of "never
 * reported" panels, which is honest but useless as a default. The user can still
 * change project afterwards.
 */

import { keepOpenMenuKeys } from "../../../shared/ui/openMenuKeys";
import { helpTarget } from "../../../shared/help/targets";
import { Icon } from "../../../shared/ui/Icon";
import { useDashboard } from "../data/dashboardsStore";
import { openDashboard } from "./openDashboard";

export function DashboardSwitcher() {
  const dashboards = useDashboard((s) => s.dashboards);
  const activeId = useDashboard((s) => s.activeId);
  const name = useDashboard((s) => s.dashboard.name);

  return (
    <div className="relative -mx-2 inline-flex min-h-[var(--control-height)] max-w-full items-center gap-2 rounded-[var(--radius-control)] px-2 hover:bg-sunken has-[select:focus-visible]:outline-2 has-[select:focus-visible]:outline-accent-mark">
      <h1 className="truncate text-[20px] leading-tight font-semibold tracking-[-0.01em]">{name}</h1>
      <label className="sr-only" htmlFor="dashboard-switcher">
        Dashboard
      </label>
      <select
        id="dashboard-switcher"
        {...helpTarget("dashboard")}
        value={activeId}
        onKeyDown={keepOpenMenuKeys}
        onChange={(e) => openDashboard(e.target.value)}
        className="menu-select peer absolute inset-0 w-full cursor-pointer appearance-none bg-surface text-[13px] text-ink opacity-0"
      >
        {dashboards.map((d) => (
          <option key={d.id} value={d.id}>
            {d.name}
          </option>
        ))}
      </select>
      {/* After the select, which turns it over while the list is open. */}
      <Icon name="caretDown" className="menu-caret pointer-events-none text-[12px] text-muted" />
    </div>
  );
}
