/** PanelGrid — "remove from this view" / "show here" (P9, the DoD item that
 *  says the two must be distinct from delete and both reversible). Every
 *  Panel's own query is mocked: the grid and its menu don't need real data
 *  to prove this, and a real Worker doesn't exist in jsdom. */

import { render, screen, waitFor, within } from "@testing-library/react";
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

// Regression for the tablet overflow the UI audit found: panels animated their
// first layout in from unmeasured (width 0) positions, so right after load they
// sat far off to the side. The first layout must snap; later ones may glide.
describe("PanelGrid — first layout", () => {
  it("does not animate panels into their first layout, then allows it", async () => {
    render(<PanelGrid view="board" />);
    const frame = screen.getByRole("group", { name: /^Fleet SOC, row/ });
    expect(frame.style.transition).toBe("none");

    await waitFor(() => expect(frame.style.transition).toContain("left"));
  });
});

describe("PanelGrid — remove from this view / show here (ADR 0002, P9)", () => {
  it("has no 'hidden from this view' disclosure while every panel has a slot", () => {
    render(<PanelGrid view="board" />);
    expect(screen.queryByText(/hidden from this view/)).not.toBeInTheDocument();
  });

  // UI audit (A5): a disclosure above the grid pushes the first chart down for
  // what is the exception, not the rule.
  it("puts the 'hidden from this view' disclosure after the grid, not above it", async () => {
    render(<PanelGrid view="board" />);
    await userEvent.click(screen.getByRole("button", { name: "Remove Pack temperature from this view" }));

    const disclosure = screen.getByText("1 panel hidden from this view").closest("details")!;
    const remainingPanel = screen.getByRole("group", { name: /^Fleet SOC, row/ });
    expect(remainingPanel.compareDocumentPosition(disclosure) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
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

describe("PanelGrid — expand a panel (every view)", () => {
  it.each(["orbit", "ledger", "topology", "board"] as const)("%s: Expand opens that panel in a dialog, Minimize closes it and returns focus", async (view) => {
    // The beforeEach seed places panels in every view's layout, so the same two are present in each.
    render(<PanelGrid view={view} />);
    const expand = screen.getByRole("button", { name: "Expand Pack temperature" });
    await userEvent.click(expand);

    const dialog = screen.getByRole("dialog", { name: "Pack temperature, expanded view" });
    expect(dialog).toBeInTheDocument();
    // Only the one panel is expanded — the other is still just in the grid.
    expect(screen.getAllByRole("dialog")).toHaveLength(1);

    await userEvent.click(within(dialog).getByRole("button", { name: "Close expanded view" }));
    expect(screen.queryByRole("dialog", { name: /expanded view/ })).not.toBeInTheDocument();
    expect(expand).toHaveFocus();
  });

  it("every panel in the grid has its own Expand button", () => {
    render(<PanelGrid view="board" />);
    expect(screen.getByRole("button", { name: "Expand Pack temperature" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Expand Fleet SOC" })).toBeInTheDocument();
  });

  it("Escape closes the expanded view", async () => {
    render(<PanelGrid view="board" />);
    await userEvent.click(screen.getByRole("button", { name: "Expand Fleet SOC" }));
    expect(screen.getByRole("dialog", { name: "Fleet SOC, expanded view" })).toBeInTheDocument();
    await userEvent.keyboard("{Escape}");
    expect(screen.queryByRole("dialog", { name: /expanded view/ })).not.toBeInTheDocument();
  });

  it("Expand sits in the same strip as the hover icons — Expand always showing, the others fading in", () => {
    render(<PanelGrid view="board" />);
    const expand = screen.getByRole("button", { name: "Expand Pack temperature" });
    const edit = screen.getByRole("button", { name: "Edit Pack temperature" });

    const strip = expand.parentElement!;
    expect(strip).toContainElement(edit);
    // The editing icons live in a wrapper that is hidden until hover/focus; Expand is outside it.
    expect(edit.parentElement).toHaveClass("opacity-0");
    expect(expand.parentElement).not.toHaveClass("opacity-0");
    // Same size and spacing as its neighbours, so the icons read as one set.
    expect(expand).toHaveClass("rounded", "p-1", "text-muted");
    expect(edit).toHaveClass("rounded", "p-1", "text-muted");
  });

  it("a two-column tile drops its editing icons under Expand instead of covering its title; a wide panel keeps them in the row", () => {
    const tile = makePanel({ title: "Compact tile", viz: "stat", stream: "battery", field: "soc_pct", layout: { x: 9, y: 0, w: 2, h: 5 } });
    useDashboard.setState((prev) => ({ dashboard: { ...prev.dashboard, panels: [...prev.dashboard.panels, tile] } }));
    render(<PanelGrid view="board" />);

    const tileEdit = screen.getByRole("button", { name: "Edit Compact tile" });
    expect(tileEdit.parentElement).toHaveClass("absolute", "top-full");
    // Expand itself stays on the title row, in the always-visible part of the strip.
    expect(screen.getByRole("button", { name: "Expand Compact tile" }).parentElement).not.toHaveClass("opacity-0");

    const wideEdit = screen.getByRole("button", { name: "Edit Pack temperature" });
    expect(wideEdit.parentElement).not.toHaveClass("top-full");
  });

  // Regression: the strip used group-focus-within, so a mouse click (or focus
  // returning to Expand after the dialog closed) left a panel's edit / copy /
  // delete icons showing until you clicked elsewhere — they looked "always on".
  // Only keyboard focus (:focus-visible) or hover may reveal them now.
  it("reveals the editing icons on hover or keyboard focus only — a mouse-focused button no longer pins them open", () => {
    render(<PanelGrid view="board" />);
    const wrapper = screen.getByRole("button", { name: "Edit Pack temperature" }).parentElement!;
    expect(wrapper).toHaveClass("opacity-0", "group-hover:opacity-100", "group-has-[:focus-visible]:opacity-100");
    expect(wrapper.className).not.toContain("focus-within");
  });
});
