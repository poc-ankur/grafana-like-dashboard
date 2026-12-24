/**
 * The restored dashboard must open on its own project — and a project named
 * in the URL must still win. Both hooks run together here, in the order
 * DashboardPage calls them, because the bug this guards against was the
 * interaction: useUrlSync writes ?fleet= on mount, before hydration finishes,
 * so a later "did the URL name a project?" check always said yes.
 */

import { act, render } from "@testing-library/react";
import { beforeEach, describe, expect, it } from "vitest";
import { useDashboard } from "../data/dashboardsStore";
import { seedDashboards } from "../data/seed";
import { useScope } from "../../../shared/scope/scopeStore";
import { useUrlSync } from "../../scope/useUrlSync";
import { useOpenDashboardProject } from "./useOpenDashboardProject";

function Harness() {
  useUrlSync();
  useOpenDashboardProject();
  return null;
}

function restoredTruckOperations() {
  const seeds = seedDashboards();
  const truck = seeds.find((d) => d.id === "truck-operations")!;
  useDashboard.setState({ dashboards: seeds, dashboard: truck, activeId: truck.id, hydrated: false });
}

beforeEach(() => {
  useScope.setState({ fleetId: "zypp-del", deviceId: null, region: null, scope: "fleet", range: "6h" });
});

describe("useOpenDashboardProject", () => {
  it("opens the restored dashboard's project on a bare URL", () => {
    window.history.replaceState(null, "", "/dashboards");
    restoredTruckOperations();
    render(<Harness />);
    // Hydration finishes after mount, as it does behind the boot screen.
    act(() => useDashboard.setState({ hydrated: true }));
    expect(useScope.getState().fleetId).toBe("haul-trk");
  });

  it("lets a project named in the URL win over the restored dashboard's", () => {
    window.history.replaceState(null, "", "/dashboards?fleet=pilot-pnq");
    restoredTruckOperations();
    render(<Harness />);
    act(() => useDashboard.setState({ hydrated: true }));
    expect(useScope.getState().fleetId).toBe("pilot-pnq");
  });
});
