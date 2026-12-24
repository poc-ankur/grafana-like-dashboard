/** PanelModal — the expanded view: a real dialog that closes three ways, traps
 *  focus, hands it back, and describes the panel it shows. useQuery is mocked:
 *  the dialog's behaviour does not need a Worker. */

import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { makePanel } from "../domain/panelSpec";
import { useScope } from "../../../shared/scope/scopeStore";
import { useUi } from "../../../app/uiStore";
import { PanelModal } from "./PanelModal";

const outcome = vi.hoisted(() => ({ current: { result: { status: "loading" }, refreshing: false } as unknown }));
const seenOptions = vi.hoisted(() => ({ list: [] as unknown[] }));
vi.mock("../../../shared/query/useQuery", () => ({
  useQuery: (_request: unknown, _deps: unknown, options: unknown) => {
    seenOptions.list.push(options);
    return outcome.current;
  },
}));

const spec = makePanel({ title: "Pack temperature", viz: "timeseries", stream: "battery", field: "cell_temp_max_c", aggregation: "max" });

beforeEach(() => {
  outcome.current = { result: { status: "loading" }, refreshing: false };
  seenOptions.list = [];
  useScope.setState({ fleetId: "zypp-del", deviceId: null, region: null, range: "6h", tick: 0 });
});

describe("PanelModal", () => {
  it("asks for its data ahead of the page's other panels — it is what the user is looking at", () => {
    render(<PanelModal spec={spec} opener={null} onClose={() => {}} />);
    expect(seenOptions.list.length).toBeGreaterThan(0);
    expect(seenOptions.list.every((o) => (o as { priority?: string } | undefined)?.priority === "high")).toBe(true);
  });

  it("is a modal dialog named for the panel, showing that panel", () => {
    render(<PanelModal spec={spec} opener={null} onClose={() => {}} />);
    const dialog = screen.getByRole("dialog", { name: "Pack temperature, expanded view" });
    expect(dialog).toHaveAttribute("aria-modal", "true");
    expect(within(dialog).getByRole("heading", { name: "Pack temperature" })).toBeInTheDocument();
  });

  it("closes with the Minimize button", async () => {
    const onClose = vi.fn();
    render(<PanelModal spec={spec} opener={null} onClose={onClose} />);
    await userEvent.click(screen.getByRole("button", { name: "Close expanded view" }));
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it("closes with Escape", async () => {
    const onClose = vi.fn();
    render(<PanelModal spec={spec} opener={null} onClose={onClose} />);
    await userEvent.keyboard("{Escape}");
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it("closes on a click on the backdrop, but not on a click inside the dialog", async () => {
    const onClose = vi.fn();
    const { container } = render(<PanelModal spec={spec} opener={null} onClose={onClose} />);
    await userEvent.click(screen.getByRole("dialog"));
    expect(onClose).not.toHaveBeenCalled();
    await userEvent.click(container.firstElementChild as HTMLElement);
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it("moves focus in on open and keeps Tab inside the dialog", async () => {
    render(<PanelModal spec={spec} opener={null} onClose={() => {}} />);
    const close = screen.getByRole("button", { name: "Close expanded view" });
    expect(close).toHaveFocus();
    // Shift+Tab from the first focusable wraps to the last — never out to the page.
    await userEvent.tab({ shift: true });
    expect(screen.getByRole("dialog")).toContainElement(document.activeElement as HTMLElement);
  });

  it("gives focus back to the button that opened it", () => {
    const opener = document.createElement("button");
    document.body.appendChild(opener);
    const { unmount } = render(<PanelModal spec={spec} opener={opener} onClose={() => {}} />);
    unmount();
    expect(opener).toHaveFocus();
    opener.remove();
  });

  it("describes the query, the limits and the scope it is reading", () => {
    useScope.setState({ range: "24h", region: "Delhi NCR" });
    render(<PanelModal spec={spec} opener={null} onClose={() => {}} />);
    const details = screen.getByRole("complementary", { name: "Panel details" });
    expect(within(details).getByText("Battery")).toBeInTheDocument();
    expect(within(details).getByText("Max cell temperature")).toBeInTheDocument();
    expect(within(details).getByText("maximum")).toBeInTheDocument();
    // Catalog limits for max cell temperature: warn 55, crit 62.
    expect(within(details).getByText("Warning above")).toBeInTheDocument();
    expect(within(details).getByText("Critical above")).toBeInTheDocument();
    expect(within(details).getByText("24h")).toBeInTheDocument();
    expect(within(details).getByText("Delhi NCR")).toBeInTheDocument();
  });

  it("says so, instead of inventing limits, when a field has none", () => {
    const plain = makePanel({ title: "Fleet SOC", viz: "stat", stream: "battery", field: "soc_pct" });
    render(<PanelModal spec={plain} opener={null} onClose={() => {}} />);
    expect(screen.getByText("No limits defined for this field.")).toBeInTheDocument();
  });

  it("shows freshness from the panel's own result, in the amber/red reporting colours", () => {
    const now = Date.now();
    outcome.current = {
      refreshing: false,
      result: {
        status: "ok",
        series: [],
        rows: [],
        freshness: { lastAt: now, expectedEverySec: 10, stale: false, staleCount: 59, totalCount: 1200 },
        tookMs: 1,
      },
    };
    // A table, not a line chart: jsdom has no canvas for uPlot to draw on.
    const table = makePanel({ title: "Devices", viz: "table", stream: "battery", field: "soc_pct" });
    render(<PanelModal spec={table} opener={null} onClose={() => {}} />);
    const details = screen.getByRole("complementary", { name: "Panel details" });
    const silent = within(details).getByText("59 of 1200");
    expect(silent.style.color).toBe("var(--color-warn-ink)");
  });
});

describe("PanelModal — what the panel is filtered to", () => {
  it("says a cohort-pinned panel reads only that cohort", () => {
    const pinned = makePanel({ title: "B failed", viz: "stat", stream: "action_status", field: "failed", aggregation: "sum", cohort: "B" });
    render(<PanelModal spec={pinned} opener={null} onClose={() => {}} />);
    expect(screen.getByText("Cohort B · phase 1")).toBeInTheDocument();
  });

  it("says an unpinned panel reads every cohort", () => {
    render(<PanelModal spec={spec} opener={null} onClose={() => {}} />);
    expect(screen.getByText("all cohorts")).toBeInTheDocument();
  });

  it("names the project, not its id", () => {
    render(<PanelModal spec={spec} opener={null} onClose={() => {}} />);
    expect(screen.getByText("Metro Delivery 2W")).toBeInTheDocument();
  });
});

it("closes before it hands its panel to the assistant, which would open underneath it", async () => {
  const now = Date.now();
  outcome.current = {
    result: { status: "ok", rows: [], series: [{ key: "a", label: "Fleet", points: [[now - 60_000, 40], [now, 60]], lastAt: now, stale: false, deviceCount: 5, staleCount: 0 }], freshness: { lastAt: now, expectedEverySec: 10, stale: false, staleCount: 0, totalCount: 5 }, tookMs: 1 },
    refreshing: false,
  };
  const onClose = vi.fn();
  render(<PanelModal spec={{ ...spec, viz: "stat" }} opener={null} onClose={onClose} />);
  await userEvent.click(screen.getByRole("button", { name: "Investigate Pack temperature" }));
  expect(onClose).toHaveBeenCalledOnce();
  expect(useUi.getState()).toMatchObject({ assistantOpen: true, assistantRequest: { investigate: spec.id } });
});
