/**
 * The metric picker is where a Bytebeam engineer meets the catalog: streams by
 * their label and their own name, fields with their units, a one-line
 * description and the MQTT topic underneath, and a cohort filter for rollout
 * panels. Queried by role and accessible name, so the a11y wiring is what is
 * under test.
 */

import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it } from "vitest";
import { useDashboard } from "../data/dashboardsStore";
import { makePanel } from "../domain/panelSpec";
import { PanelEditor } from "./PanelEditor";

const spec = makePanel({ title: "Pack temperature", viz: "timeseries", stream: "battery", field: "cell_temp_max_c", aggregation: "max" });

beforeEach(() => {
  const dashboard = { id: "default", name: "Fleet Overview", panels: [spec] };
  useDashboard.setState({ dashboard, dashboards: [dashboard], activeId: "default", editingPanelId: spec.id });
});

const current = () => useDashboard.getState().dashboard.panels[0]!;

describe("PanelEditor metric picker", () => {
  it("lists each stream by its label and its Bytebeam stream name", () => {
    render(<PanelEditor />);
    const stream = screen.getByRole("combobox", { name: "Stream" });
    expect(stream).toHaveDisplayValue("Battery (BMS) · battery");
    expect(screen.getByRole("option", { name: "Device shadow · device_shadow" })).toBeInTheDocument();
    expect(screen.getByRole("option", { name: "Action status · update_firmware · action_status" })).toBeInTheDocument();
  });

  it("shows each field with its unit", () => {
    render(<PanelEditor />);
    expect(screen.getByRole("combobox", { name: "Field" })).toHaveDisplayValue("Max cell temperature (°C)");
    expect(screen.getByRole("option", { name: "Cell imbalance (mV)" })).toBeInTheDocument();
  });

  it("describes the chosen field and its stream, wired to the field picker", () => {
    render(<PanelEditor />);
    const fieldPicker = screen.getByRole("combobox", { name: "Field" });
    expect(fieldPicker).toHaveAccessibleDescription(/Hottest cell in the pack\. Warning at 55 °C, critical at 62 °C\./);
    expect(fieldPicker).toHaveAccessibleDescription(/\/tenants\/\{tenant_id\}\/devices\/\{device_id\}\/events\/battery\/jsonarray/);
  });

  it("updates the description when the field changes", async () => {
    render(<PanelEditor />);
    await userEvent.selectOptions(screen.getByRole("combobox", { name: "Field" }), "pack_voltage_v");
    expect(screen.getByRole("combobox", { name: "Field" })).toHaveAccessibleDescription(/Total pack voltage/);
  });

  it("says a derived stream is computed by the platform rather than naming a topic", async () => {
    render(<PanelEditor />);
    await userEvent.selectOptions(screen.getByRole("combobox", { name: "Stream" }), "connectivity");
    const fieldPicker = screen.getByRole("combobox", { name: "Field" });
    expect(fieldPicker).toHaveDisplayValue("Devices online (devices)");
    expect(fieldPicker).toHaveAccessibleDescription(/Computed by the platform\./);
  });

  it("pins a panel to one rollout cohort, and back to all", async () => {
    render(<PanelEditor />);
    const cohort = screen.getByRole("combobox", { name: "Cohort" });
    expect(cohort).toHaveDisplayValue("All cohorts");
    await userEvent.selectOptions(cohort, "B");
    expect(current().query.cohort).toBe("B");
    expect(cohort).toHaveDisplayValue("Cohort B · phase 1");
    await userEvent.selectOptions(cohort, "");
    expect(current().query.cohort).toBeNull();
  });

  it("offers cohort as a grouping", async () => {
    render(<PanelEditor />);
    await userEvent.selectOptions(screen.getByRole("combobox", { name: "Group by" }), "cohort");
    expect(current().query.groupBy).toBe("cohort");
  });
});

describe("PanelEditor — platform-computed streams", () => {
  it("does not offer an aggregation choice the Worker would ignore", async () => {
    render(<PanelEditor />);
    await userEvent.selectOptions(screen.getByRole("combobox", { name: "Stream" }), "connectivity");
    const aggregation = screen.getByRole("combobox", { name: "Aggregation" });
    expect(aggregation).toBeDisabled();
    expect(aggregation).toHaveDisplayValue("sum");
    expect(current().query.aggregation).toBe("sum");
  });
});
