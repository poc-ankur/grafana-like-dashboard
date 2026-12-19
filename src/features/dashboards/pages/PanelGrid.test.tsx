/** PanelGrid — "remove from this view" / "show here" (P9, the DoD item that
 *  says the two must be distinct from delete and both reversible). Every
 *  Panel's own query is mocked: the grid and its menu don't need real data
 *  to prove this, and a real Worker doesn't exist in jsdom. */

import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { useDashboard } from "../data/dashboardsStore";
import { makePanel } from "../domain/panelSpec";
import { PanelGrid } from "./PanelGrid";

vi.mock("../../../shared/query/useQuery", () => ({
  useQuery: () => ({ result: { status: "loading" }, refreshing: false }),
}));

// hideFromView/showInView persist through idb-keyval, which has no real
// IndexedDB to write to in jsdom — mocked the same way dashboardsStore's own
// tests mock it, so a real commit doesn't throw an unhandled exception.
vi.mock("idb-keyval", () => ({
  get: vi.fn(() => Promise.resolve(undefined)),
  set: vi.fn(() => Promise.resolve()),
}));

function resetDashboard(): void {
  const a = makePanel({ title: "Pack temperature", viz: "timeseries", stream: "battery", field: "cell_temp_max_c" });
  const b = makePanel({ title: "Fleet SOC", viz: "stat", stream: "battery", field: "soc_pct", layout: { x: 6, y: 0, w: 3, h: 5 } });
  useDashboard.setState((prev) => ({ dashboard: { ...prev.dashboard, panels: [a, b] } }));
}

beforeEach(() => {
  resetDashboard();
});

describe("PanelGrid — remove from this view / show here (ADR 0002, P9)", () => {
  it("has no 'hidden from this view' disclosure while every panel has a slot", () => {
    render(<PanelGrid view="board" />);
    expect(screen.queryByText(/hidden from this view/)).not.toBeInTheDocument();
  });

  it("removing a panel from this view hides it here but keeps it everywhere else", async () => {
    render(<PanelGrid view="board" />);
    const panelId = useDashboard.getState().dashboard.panels[0]!.id;

    await userEvent.click(screen.getByRole("button", { name: "Remove Pack temperature from this view" }));

    expect(screen.queryByText("Pack temperature", { selector: "h3, [role=heading]" })).not.toBeInTheDocument();
    expect(screen.getByText("1 panel hidden from this view")).toBeInTheDocument();

    const panel = useDashboard.getState().dashboard.panels.find((p) => p.id === panelId)!;
    expect(panel.layouts.board).toBeNull();
    expect(panel.layouts.orbit).not.toBeNull();
  });

  it("'Show here' restores it to this view, and the disclosure clears once nothing is hidden", async () => {
    render(<PanelGrid view="board" />);
    const panelId = useDashboard.getState().dashboard.panels[0]!.id;
    await userEvent.click(screen.getByRole("button", { name: "Remove Pack temperature from this view" }));

    const disclosure = screen.getByText("1 panel hidden from this view").closest("details")!;
    await userEvent.click(within(disclosure).getByRole("button", { name: "Show Pack temperature here" }));

    expect(screen.queryByText(/hidden from this view/)).not.toBeInTheDocument();
    expect(useDashboard.getState().dashboard.panels.find((p) => p.id === panelId)!.layouts.board).not.toBeNull();
  });

  it("'Remove from this view' never deletes the panel — delete is a separate, explicit action", async () => {
    render(<PanelGrid view="board" />);
    const before = useDashboard.getState().dashboard.panels.length;

    await userEvent.click(screen.getByRole("button", { name: "Remove Pack temperature from this view" }));

    expect(useDashboard.getState().dashboard.panels).toHaveLength(before);
  });
});
