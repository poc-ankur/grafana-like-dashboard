/**
 * The one rule both the switcher and the command palette use to open a
 * dashboard. The palette used to apply a stored project id unchecked.
 */

import { beforeEach, describe, expect, it } from "vitest";
import { useDashboard } from "../data/dashboardsStore";
import { seedDashboards } from "../data/seed";
import { useScope } from "../../../shared/scope/scopeStore";
import { openDashboard } from "./openDashboard";

beforeEach(() => {
  const seeds = seedDashboards();
  useDashboard.setState({ dashboards: seeds, dashboard: seeds[0]!, activeId: "default" });
  useScope.setState({ fleetId: "zypp-del", deviceId: null, region: null, scope: "fleet" });
});

describe("openDashboard", () => {
  it("opens the dashboard on its own project", () => {
    openDashboard("platform-health");
    expect(useDashboard.getState().activeId).toBe("platform-health");
    expect(useScope.getState().fleetId).toBe("platform");
  });

  it("opens a dashboard whose stored project no longer exists without touching the scope", () => {
    const seeds = seedDashboards();
    const stale = { ...seeds[1]!, projectId: "retired-project" };
    useDashboard.setState({ dashboards: [seeds[0]!, stale] });
    openDashboard(stale.id);
    expect(useDashboard.getState().activeId).toBe(stale.id);
    expect(useScope.getState().fleetId).toBe("zypp-del");
  });

  it("ignores an unknown dashboard", () => {
    openDashboard("nope");
    expect(useDashboard.getState().activeId).toBe("default");
    expect(useScope.getState().fleetId).toBe("zypp-del");
  });
});
