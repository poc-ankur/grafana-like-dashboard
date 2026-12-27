/** PanelGrid — "remove from this view" / "show here" (P9, the DoD item that
 *  says the two must be distinct from delete and both reversible). Every
 *  Panel's own query is mocked: the grid and its menu don't need real data
 *  to prove this, and a real Worker doesn't exist in jsdom. */

import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { useDashboard } from "../data/dashboardsStore";
import { makePanel } from "../domain/panelSpec";
import { boxStyle } from "../domain/gridEngine";
import { PanelGrid } from "./PanelGrid";

// A live getter so a test can flip the flag the way a developer would in featureFlags.ts.
const flags = vi.hoisted(() => ({ autoFit: false }));
vi.mock("../../../app/featureFlags", () => ({
  get SHOW_AUTO_FIT() {
    return flags.autoFit;
  },
  SHOW_SHARE: false,
}));

vi.mock("../../../shared/query/useQuery", () => ({
  useQuery: () => ({ result: { status: "loading" }, refreshing: false }),
}));

// hideFromView/showInView persist through idb-keyval, which has no real
// IndexedDB to write to in jsdom — mocked the same way dashboardsStore's own
// tests mock it, so a real commit doesn't throw an unhandled exception.
vi.mock("../../../shared/storage/workspace", async (importOriginal) => ({ ...(await importOriginal()), 
  get: vi.fn(() => Promise.resolve(undefined)),
  set: vi.fn(() => Promise.resolve()),
}));

/** Edit, Duplicate, Remove and Delete live behind each panel's three dots. */
async function choose(item: string, title: string) {
  await userEvent.click(screen.getByRole("button", { name: `More options for ${title}` }));
  await userEvent.click(screen.getByRole("menuitem", { name: item }));
}

function resetDashboard(): void {
  const a = makePanel({ title: "Pack temperature", viz: "timeseries", stream: "battery", field: "cell_temp_max_c" });
  const b = makePanel({ title: "Fleet SOC", viz: "stat", stream: "battery", field: "soc_pct", layout: { x: 6, y: 0, w: 3, h: 5 } });
  // The store outlives each test, so what one test was editing is cleared too.
  useDashboard.setState((prev) => ({ dashboard: { ...prev.dashboard, panels: [a, b] }, editingPanelId: null, hydrated: false }));
}

beforeEach(() => {
  resetDashboard();
  flags.autoFit = false;
});

// Auto-fit is parked behind SHOW_AUTO_FIT (src/app/featureFlags.ts): hidden now,
// but turning the flag on must bring the working button straight back.
describe("PanelGrid — Auto-fit button flag", () => {
  it("does not render the Auto-fit button while SHOW_AUTO_FIT is off", () => {
    render(<PanelGrid view="board" />);
    expect(screen.queryByRole("button", { name: "Auto-fit panels" })).not.toBeInTheDocument();
  });

  it("renders it again, and it still announces the result, once the flag is on", async () => {
    flags.autoFit = true;
    render(<PanelGrid view="board" />);
    await userEvent.click(screen.getByRole("button", { name: "Auto-fit panels" }));
    expect(await screen.findByText(/^Auto-fit: arranged 2 panels/)).toBeInTheDocument();
  });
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

// A panel added while the grid is on screen can land below the fold. It is
// scrolled to and marked once the scroll ends, so it is found at a glance.
describe("PanelGrid — a newly added panel", () => {
  it("is marked as the place just arrived at, without stealing focus from the ask bar", async () => {
    useDashboard.setState({ hydrated: true });
    render(<PanelGrid view="board" />);
    const askBar = document.createElement("input");
    document.body.append(askBar);
    askBar.focus();

    const added = makePanel({ title: "Brand new panel", viz: "stat", stream: "battery", field: "soc_pct" });
    act(() => useDashboard.getState().addPanel(added));

    const frame = await screen.findByRole("group", { name: /^Brand new panel, row/ });
    await waitFor(() => expect(frame).toHaveAttribute("data-arrived"));
    expect(document.activeElement).toBe(askBar);
    askBar.remove();
  });
});

// The editor sheet floats over the page's right edge, so an edit used to be
// judged against a chart that might be hidden behind it. The panel being edited
// is ringed and the others recede, so it is findable at a glance.
describe("PanelGrid — spotlight while the editor is open", () => {
  const frame = (name: RegExp) => screen.getByRole("group", { name });

  it("leaves every panel as it is when nothing is being edited", () => {
    render(<PanelGrid view="board" />);
    for (const f of [frame(/^Pack temperature, row/), frame(/^Fleet SOC, row/)]) {
      expect(f).not.toHaveClass("ring-[3px]");
      expect(f).not.toHaveClass("opacity-45");
    }
  });

  it("labels the panel being edited in words, not only colour", () => {
    render(<PanelGrid view="board" />);
    expect(screen.queryByText("Editing")).not.toBeInTheDocument();

    act(() => useDashboard.setState({ editingPanelId: useDashboard.getState().dashboard.panels[0]!.id }));
    const tag = screen.getByText("Editing");
    expect(frame(/^Pack temperature, row/)).toContainElement(tag);
    expect(frame(/^Fleet SOC, row/)).not.toContainElement(tag);
  });

  it("rings the panel being edited and dims the others", () => {
    render(<PanelGrid view="board" />);
    act(() => useDashboard.setState({ editingPanelId: useDashboard.getState().dashboard.panels[0]!.id }));

    expect(frame(/^Pack temperature, row/)).toHaveClass("ring-[3px]");
    expect(frame(/^Pack temperature, row/)).not.toHaveClass("opacity-45");
    expect(frame(/^Fleet SOC, row/)).toHaveClass("opacity-45");
    expect(frame(/^Fleet SOC, row/)).not.toHaveClass("ring-[3px]");
  });

  it("dims, but does not disable, the other panels: their edit control still works", async () => {
    render(<PanelGrid view="board" />);
    const [a, b] = useDashboard.getState().dashboard.panels;
    act(() => useDashboard.setState({ editingPanelId: a!.id }));

    await choose("Edit Fleet SOC", "Fleet SOC");

    expect(useDashboard.getState().editingPanelId).toBe(b!.id);
    expect(frame(/^Fleet SOC, row/)).toHaveClass("ring-[3px]");
  });

  it("clears the spotlight when the editor closes", () => {
    render(<PanelGrid view="board" />);
    act(() => useDashboard.setState({ editingPanelId: useDashboard.getState().dashboard.panels[0]!.id }));
    act(() => useDashboard.setState({ editingPanelId: null }));

    expect(frame(/^Fleet SOC, row/)).not.toHaveClass("opacity-45");
    expect(frame(/^Pack temperature, row/)).not.toHaveClass("ring-[3px]");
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
    await choose("Remove Pack temperature from this view", "Pack temperature");

    const disclosure = screen.getByText("1 panel hidden from this view").closest("details")!;
    const remainingPanel = screen.getByRole("group", { name: /^Fleet SOC, row/ });
    expect(remainingPanel.compareDocumentPosition(disclosure) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it("removing a panel from this view hides it here but keeps it everywhere else", async () => {
    render(<PanelGrid view="board" />);
    const panelId = useDashboard.getState().dashboard.panels[0]!.id;

    await choose("Remove Pack temperature from this view", "Pack temperature");

    expect(screen.queryByText("Pack temperature", { selector: "h3, [role=heading]" })).not.toBeInTheDocument();
    expect(screen.getByText("1 panel hidden from this view")).toBeInTheDocument();

    const panel = useDashboard.getState().dashboard.panels.find((p) => p.id === panelId)!;
    expect(panel.layouts.board).toBeNull();
    expect(panel.layouts.orbit).not.toBeNull();
  });

  it("'Show here' restores it to this view, and the disclosure clears once nothing is hidden", async () => {
    render(<PanelGrid view="board" />);
    const panelId = useDashboard.getState().dashboard.panels[0]!.id;
    await choose("Remove Pack temperature from this view", "Pack temperature");

    const disclosure = screen.getByText("1 panel hidden from this view").closest("details")!;
    await userEvent.click(within(disclosure).getByRole("button", { name: "Show Pack temperature here" }));

    expect(screen.queryByText(/hidden from this view/)).not.toBeInTheDocument();
    expect(useDashboard.getState().dashboard.panels.find((p) => p.id === panelId)!.layouts.board).not.toBeNull();
  });

  it("'Remove from this view' never deletes the panel — delete is a separate, explicit action", async () => {
    render(<PanelGrid view="board" />);
    const before = useDashboard.getState().dashboard.panels.length;

    await choose("Remove Pack temperature from this view", "Pack temperature");

    expect(useDashboard.getState().dashboard.panels).toHaveLength(before);
  });
});

// While a panel is dragged the user must see where it will land: a dashed slot
// at the target cell, with neighbours already laid out as they will be after the
// drop. Pointer events are driven by hand — jsdom has no layout, so the grid's
// measured width is stubbed to make one column step a known number of pixels.
describe("PanelGrid — drag preview (drop slot)", () => {
  const GRID_WIDTH = 1212; // one column step is (1212 - 11 gaps) / 12 + gap ≈ 102px
  const STEP = 102;

  function stubWidth() {
    const spy = vi.spyOn(HTMLElement.prototype, "clientWidth", "get").mockReturnValue(GRID_WIDTH);
    return () => spy.mockRestore();
  }

  function beginDrag(name: string) {
    const frame = screen.getByRole("group", { name: new RegExp(`^${name}, row`) });
    const handle = within(frame).getByRole("heading", { level: 2 });
    fireEvent.pointerDown(handle, { button: 0, isPrimary: true, clientX: 0, clientY: 0, pointerId: 1 });
    return handle;
  }

  const moveTo = (x: number, y: number) => fireEvent.pointerMove(document, { clientX: x, clientY: y, isPrimary: true, pointerId: 1 });

  it("shows no slot until a drag starts", () => {
    const restore = stubWidth();
    render(<PanelGrid view="board" />);
    expect(screen.queryByTestId("drop-slot")).not.toBeInTheDocument();
    restore();
  });

  it("shows a slot at the target cell while dragging, leaves the panel at its origin, and removes the slot on drop", async () => {
    const restore = stubWidth();
    render(<PanelGrid view="board" />);
    const before = useDashboard.getState().dashboard.panels.find((p) => p.title === "Pack temperature")!.layouts.board!;

    beginDrag("Pack temperature");
    moveTo(STEP * 2, 0); // two columns right
    moveTo(STEP * 2, 1); // a second event, as a real drag sends many

    const slot = await screen.findByTestId("drop-slot");
    expect(slot).toHaveAttribute("aria-hidden", "true");
    // Two columns right of the origin, in the engine's own pixel maths.
    expect(slot.style.left).toBe(`${boxStyle({ id: "x", ...before, x: before.x + 2 }, GRID_WIDTH).left}px`);

    // Nothing is committed mid-drag: the stored layout is still the origin.
    expect(useDashboard.getState().dashboard.panels.find((p) => p.title === "Pack temperature")!.layouts.board!.x).toBe(before.x);

    fireEvent.pointerUp(document, { clientX: STEP * 2, clientY: 1, isPrimary: true, pointerId: 1 });
    await waitFor(() => expect(screen.queryByTestId("drop-slot")).not.toBeInTheDocument());
    expect(useDashboard.getState().dashboard.panels.find((p) => p.title === "Pack temperature")!.layouts.board!.x).toBe(before.x + 2);
    restore();
  });

  it("Escape cancels the drag: the slot goes away and the layout is untouched", async () => {
    const restore = stubWidth();
    render(<PanelGrid view="board" />);
    const before = useDashboard.getState().dashboard.panels.find((p) => p.title === "Pack temperature")!.layouts.board!;

    beginDrag("Pack temperature");
    moveTo(STEP * 2, 0);
    moveTo(STEP * 2, 1);
    await screen.findByTestId("drop-slot");

    fireEvent.keyDown(document, { key: "Escape", code: "Escape" });
    await waitFor(() => expect(screen.queryByTestId("drop-slot")).not.toBeInTheDocument());
    expect(useDashboard.getState().dashboard.panels.find((p) => p.title === "Pack temperature")!.layouts.board!.x).toBe(before.x);
    restore();
  });
});

describe("PanelGrid — resize handle placement", () => {
  // The grip sits just in from the corner, but must stay inside the panel's
  // 18px padding strip (6px inset + 12px box): insetting it further put it on
  // top of the footer's "Investigate" button in compact tiles.
  it("insets the resize grip from the corner without entering the panel's content area", () => {
    render(<PanelGrid view="board" />);
    const frame = screen.getByRole("group", { name: /^Fleet SOC, row/ });
    const grip = frame.querySelector<HTMLElement>('[title^="Drag to resize"]')!;
    expect(grip).toHaveClass("right-1.5", "bottom-1.5", "h-3", "w-3"); // 6 + 12 = 18px = --spacing-panel
    expect(grip).not.toHaveClass("right-[var(--spacing-panel)]");
    // Always visible (not revealed on hover), drawn as the textarea-style diagonal grip.
    expect(grip).not.toHaveClass("opacity-0");
    expect(grip.querySelectorAll("svg path")).toHaveLength(1);
  });
});

describe("PanelGrid — the resize tooltip", () => {
  // Regression: it said "press Shift with the arrow keys", which does nothing
  // until the panel has been picked up with Space.
  it("gives the whole keyboard sequence, Space first", () => {
    render(<PanelGrid view="board" />);
    for (const grip of screen.getAllByTitle(/^Drag to resize/)) {
      expect(grip.title).toMatch(/focus the panel, press Space, then Shift with the arrow keys/);
    }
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

  it("shows two controls on every panel, always: Expand and the three dots", () => {
    render(<PanelGrid view="board" />);
    const expand = screen.getByRole("button", { name: "Expand Pack temperature" });
    const more = screen.getByRole("button", { name: "More options for Pack temperature" });
    expect(expand.parentElement).toContainElement(more);
    for (let node: HTMLElement | null = more; node; node = node.parentElement) expect(node).not.toHaveClass("opacity-0");
    expect(screen.queryByRole("button", { name: "Drag to move panel" })).not.toBeInTheDocument();
  });
});

describe("PanelGrid — drag by the header", () => {
  const header = () => screen.getByRole("heading", { level: 2, name: "Pack temperature" }).closest("header")!;

  it("offers a grab cursor on the header, but not on a narrow screen where panels cannot move", () => {
    const { unmount } = render(<PanelGrid view="board" />);
    expect(header()).toHaveClass("cursor-grab", "active:cursor-grabbing");
    unmount();

    const spy = vi.spyOn(HTMLElement.prototype, "clientWidth", "get").mockReturnValue(500);
    render(<PanelGrid view="board" />);
    expect(header()).not.toHaveClass("cursor-grab");
    spy.mockRestore();
  });

  it("pressing on a header button does not start a drag", () => {
    render(<PanelGrid view="board" />);
    const more = screen.getByRole("button", { name: "More options for Pack temperature" });
    fireEvent.pointerDown(more, { button: 0, isPrimary: true, clientX: 0, clientY: 0, pointerId: 1 });
    fireEvent.pointerMove(document, { clientX: 200, clientY: 0, isPrimary: true, pointerId: 1 });
    expect(screen.queryByTestId("drop-slot")).not.toBeInTheDocument();
  });

  // Regression: keys pressed on a button inside a panel bubbled to the panel's
  // own handler, so Space lifted the panel instead of pressing the button.
  it("Space on a header button presses it rather than lifting the panel", async () => {
    render(<PanelGrid view="board" />);
    screen.getByRole("button", { name: "More options for Pack temperature" }).focus();
    await userEvent.keyboard(" ");
    expect(screen.getByRole("menu")).toBeInTheDocument();
    expect(screen.getByRole("group", { name: /^Pack temperature, row/ })).not.toHaveAccessibleName(/lifted/);
  });
});

// A new panel eases in; one made from a prompt also glows and shows its sparkle.
// Nothing animates on load, so the grid doesn't flash every time it opens.
describe("PanelGrid — a panel arriving", () => {
  const frameFor = (title: string) => screen.getByRole("group", { name: new RegExp(`^${title}, row`) });
  const add = (spec: ReturnType<typeof makePanel>) => act(() => useDashboard.getState().addPanel(spec));

  beforeEach(() => {
    useDashboard.setState({ hydrated: true });
  });

  it("does not animate the panels that are already there when the grid opens", () => {
    render(<PanelGrid view="board" />);
    expect(frameFor("Fleet SOC")).not.toHaveClass("panel-enter");
    expect(document.querySelector(".panel-enter")).toBeNull();
  });

  it("eases a newly added panel in, then settles", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    render(<PanelGrid view="board" />);
    add(makePanel({ title: "Hand-made", viz: "stat", stream: "battery", field: "soc_pct", createdBy: "user" }));

    expect(frameFor("Hand-made")).toHaveClass("panel-enter");
    expect(frameFor("Hand-made")).not.toHaveClass("panel-enter-ai");
    expect(frameFor("Fleet SOC")).not.toHaveClass("panel-enter");

    await act(async () => {
      await vi.advanceTimersByTimeAsync(1500);
    });
    expect(frameFor("Hand-made")).not.toHaveClass("panel-enter");
    vi.useRealTimers();
  });

  it("gives a prompt-made panel the glow too, and its sparkle mark", () => {
    render(<PanelGrid view="board" />);
    add(makePanel({ title: "Asked for", viz: "stat", stream: "battery", field: "soc_pct", createdBy: "ai", prompt: "soc for the fleet" }));

    expect(frameFor("Asked for")).toHaveClass("panel-enter", "panel-enter-ai");
    expect(within(frameFor("Asked for")).getByText("Created with AI")).toBeInTheDocument();
    // Seed and hand-made panels carry no mark.
    expect(within(frameFor("Fleet SOC")).queryByText("Created with AI")).not.toBeInTheDocument();
  });

  it("keeps the sparkle mark after the animation has finished — it is provenance, not an effect", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    render(<PanelGrid view="board" />);
    add(makePanel({ title: "Asked for", viz: "stat", stream: "battery", field: "soc_pct", createdBy: "ai", prompt: "p" }));
    await act(async () => {
      await vi.advanceTimersByTimeAsync(1500);
    });
    expect(frameFor("Asked for")).not.toHaveClass("panel-enter-ai");
    expect(within(frameFor("Asked for")).getByText("Created with AI")).toBeInTheDocument();
    vi.useRealTimers();
  });

  it("does not flash everything when a whole dashboard is swapped in at once", () => {
    render(<PanelGrid view="board" />);
    const many = Array.from({ length: 6 }, (_, i) => makePanel({ title: `Bulk ${i}`, viz: "stat", stream: "battery", field: "soc_pct" }));
    act(() => useDashboard.setState((prev) => ({ dashboard: { ...prev.dashboard, panels: many } })));
    expect(document.querySelector(".panel-enter")).toBeNull();
  });

  it("stays still until the saved dashboard has loaded, so hydration is not mistaken for creation", () => {
    useDashboard.setState({ hydrated: false });
    render(<PanelGrid view="board" />);
    const saved = makePanel({ title: "Loaded from storage", viz: "stat", stream: "battery", field: "soc_pct" });
    act(() => useDashboard.setState((prev) => ({ dashboard: { ...prev.dashboard, panels: [saved] }, hydrated: true })));
    expect(document.querySelector(".panel-enter")).toBeNull();
  });
});
