/**
 * Opening a dashboard opens the project it was built for — Truck Operations
 * on the truck project, Platform Health on Bytebeam's own — so no seed
 * dashboard lands on a page of "this project doesn't send this stream".
 */

import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it } from "vitest";
import { useDashboard } from "../data/dashboardsStore";
import { seedDashboards } from "../data/seed";
import { useScope } from "../../../shared/scope/scopeStore";
import { DashboardSwitcher } from "./DashboardSwitcher";

beforeEach(() => {
  const seeds = seedDashboards();
  useDashboard.setState({ dashboards: seeds, dashboard: seeds[0]!, activeId: "default" });
  useScope.setState({ fleetId: "zypp-del", deviceId: null, region: null, scope: "fleet" });
});

describe("DashboardSwitcher", () => {
  it("is the page's title, and changes with the dashboard", async () => {
    render(<DashboardSwitcher />);
    expect(screen.getByRole("heading", { level: 1, name: "Fleet Overview" })).toBeInTheDocument();
    await userEvent.selectOptions(screen.getByRole("combobox", { name: "Dashboard" }), "truck-operations");
    expect(screen.getByRole("heading", { level: 1, name: "Truck Operations" })).toBeInTheDocument();
  });

  it("lists every dashboard under an accessible name", () => {
    render(<DashboardSwitcher />);
    const select = screen.getByRole("combobox", { name: "Dashboard" });
    expect(select).toHaveDisplayValue("Fleet Overview");
    for (const name of ["Battery Health", "Truck Operations", "OTA Rollout", "Platform Health & Ingest"]) {
      expect(screen.getByRole("option", { name })).toBeInTheDocument();
    }
  });

  it("opens the chosen dashboard on its own project", async () => {
    render(<DashboardSwitcher />);
    await userEvent.selectOptions(screen.getByRole("combobox", { name: "Dashboard" }), "truck-operations");
    expect(useDashboard.getState().dashboard.name).toBe("Truck Operations");
    expect(useScope.getState().fleetId).toBe("haul-trk");
  });

  it("clears a device picked on another project", async () => {
    useScope.setState({ deviceId: "ZYPP-DEL-0001", scope: "device" });
    render(<DashboardSwitcher />);
    await userEvent.selectOptions(screen.getByRole("combobox", { name: "Dashboard" }), "platform-health");
    expect(useScope.getState()).toMatchObject({ fleetId: "platform", deviceId: null, scope: "fleet" });
  });
});
