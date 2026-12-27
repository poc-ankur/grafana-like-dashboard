/** Deleting a panel from its menu and resetting a dashboard can both be undone.
 *  Regression: the menu's Delete threw away what restorePanel needs, and reset
 *  replaced the whole dashboard, so neither could be taken back. */

import { act, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { useDashboard } from "../data/dashboardsStore";
import { seedDashboards } from "../data/seed";
import { makePanel } from "../domain/panelSpec";
import { PanelGrid } from "./PanelGrid";
import { UNDO_MS, UndoToast } from "./UndoToast";

vi.mock("../../../shared/query/useQuery", () => ({
  useQuery: () => ({ result: { status: "loading" }, refreshing: false }),
}));
vi.mock("../../../shared/storage/workspace", async (importOriginal) => ({ ...(await importOriginal()), 
  get: vi.fn(() => Promise.resolve(undefined)),
  set: vi.fn(() => Promise.resolve()),
}));

const dashboard = () => useDashboard.getState().dashboard;

beforeEach(() => {
  const seeds = seedDashboards();
  const panels = [
    makePanel({ title: "Pack temperature", viz: "timeseries", stream: "battery", field: "cell_temp_max_c" }),
    makePanel({ title: "Fleet SOC", viz: "stat", stream: "battery", field: "soc_pct", layout: { x: 6, y: 0, w: 3, h: 5 } }),
  ];
  const active = { ...seeds[0]!, panels };
  useDashboard.setState({ dashboard: active, dashboards: [active, ...seeds.slice(1)], activeId: active.id, undoable: null });
});

afterEach(() => {
  vi.useRealTimers();
});

async function deleteFromMenu(title: string) {
  await userEvent.click(screen.getByRole("button", { name: `More options for ${title}` }));
  await userEvent.click(screen.getByRole("menuitem", { name: `Delete ${title}` }));
}

function setup() {
  render(
    <>
      <PanelGrid view="board" />
      <UndoToast />
    </>,
  );
}

describe("UndoToast — delete from the three-dots menu", () => {
  it("says what was deleted and puts it back exactly as it was", async () => {
    setup();
    const before = dashboard();
    await deleteFromMenu("Pack temperature");
    expect(dashboard().panels.map((p) => p.title)).toEqual(["Fleet SOC"]);
    expect(screen.getByText(/^Deleted “Pack temperature”/)).toHaveAttribute("role", "status");

    await userEvent.click(screen.getByRole("button", { name: "Undo" }));
    expect(dashboard()).toEqual(before);
    expect(screen.queryByRole("button", { name: "Undo" })).not.toBeInTheDocument();
  });

  it("moves focus to Undo, since the menu the user was in has gone with the panel", async () => {
    setup();
    await deleteFromMenu("Pack temperature");
    expect(screen.getByRole("button", { name: "Undo" })).toHaveFocus();
  });

  it("can be dismissed without bringing the panel back", async () => {
    setup();
    await deleteFromMenu("Pack temperature");
    await userEvent.click(screen.getByRole("button", { name: "Dismiss" }));
    expect(screen.queryByRole("button", { name: "Undo" })).not.toBeInTheDocument();
    expect(dashboard().panels).toHaveLength(1);
  });

  it("leaves by itself, but not while the user is on it", () => {
    vi.useFakeTimers();
    render(<UndoToast />);
    act(() => useDashboard.getState().deletePanel(dashboard().panels[0]!.id));
    const undo = screen.getByRole("button", { name: "Undo" });
    act(() => undo.focus());
    act(() => vi.advanceTimersByTime(UNDO_MS * 2));
    expect(undo).toBeInTheDocument();

    act(() => undo.blur());
    act(() => vi.advanceTimersByTime(UNDO_MS + 1));
    expect(screen.queryByRole("button", { name: "Undo" })).not.toBeInTheDocument();
  });

  it("does not offer the undo on another dashboard, where the panel does not belong", () => {
    render(<UndoToast />);
    act(() => useDashboard.getState().deletePanel(dashboard().panels[0]!.id));
    act(() => useDashboard.getState().selectDashboard(useDashboard.getState().dashboards[1]!.id));
    expect(screen.queryByRole("button", { name: "Undo" })).not.toBeInTheDocument();
  });
});

describe("UndoToast — reset", () => {
  it("brings back the dashboard the reset replaced, and waits to be answered", async () => {
    render(<UndoToast />);
    const mine = dashboard();
    act(() => useDashboard.getState().resetToSeed());
    expect(dashboard()).not.toEqual(mine);
    expect(screen.getByRole("status")).toHaveTextContent("was reset to how it started");

    await userEvent.click(screen.getByRole("button", { name: "Undo" }));
    expect(dashboard()).toEqual(mine);
  });

  it("does not time out: a whole dashboard is at stake", () => {
    vi.useFakeTimers();
    render(<UndoToast />);
    act(() => useDashboard.getState().resetToSeed());
    act(() => vi.advanceTimersByTime(UNDO_MS * 10));
    expect(screen.getByRole("button", { name: "Undo" })).toBeInTheDocument();
  });

  it("is withdrawn by a later edit, which undoing would throw away", () => {
    render(<UndoToast />);
    act(() => useDashboard.getState().resetToSeed());
    act(() => useDashboard.getState().duplicatePanel(dashboard().panels[0]!.id));
    expect(screen.queryByRole("button", { name: "Undo" })).not.toBeInTheDocument();
  });

  it("brings back the speed test dashboard, which reset removes", async () => {
    render(<UndoToast />);
    act(() => useDashboard.getState().loadStressDashboard());
    act(() => useDashboard.getState().resetToSeed());
    expect(useDashboard.getState().activeId).toBe("default");
    expect(screen.getByRole("status")).toHaveTextContent("was removed");
    await userEvent.click(screen.getByRole("button", { name: "Undo" }));
    expect(useDashboard.getState().activeId).toBe("stress");
  });
});
