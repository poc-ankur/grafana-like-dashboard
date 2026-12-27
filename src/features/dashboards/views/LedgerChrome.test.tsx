/** LedgerChrome — two-line headline and the hero chart for the worst (or
 *  first) tracked panel in Ledger's own layout, never stored or editable
 *  itself. */

import { act, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { QueryOutcome } from "../../../shared/query/useQuery";
import type { QueryRequest } from "../../../shared/query/types";
import { useDashboard } from "../data/dashboardsStore";
import { useScope } from "../../../shared/scope/scopeStore";
import { makePanel } from "../domain/panelSpec";
import { LedgerChrome } from "./LedgerChrome";

vi.mock("../../../shared/query/useQuery", () => ({
  useQuery: vi.fn(),
}));

const { useQuery } = await import("../../../shared/query/useQuery");
const mockedUseQuery = vi.mocked(useQuery);

function okOutcome(partial: Partial<Extract<QueryOutcome["result"], { status: "ok" }>>): QueryOutcome {
  return {
    refreshing: false,
    result: {
      status: "ok",
      series: [],
      rows: [],
      freshness: { lastAt: Date.now(), expectedEverySec: 60, stale: false, staleCount: 20, totalCount: 1200 },
      tookMs: 1,
      ...partial,
    },
  };
}

function setResponder(byStream: Record<string, QueryOutcome>, fallback: QueryOutcome): void {
  mockedUseQuery.mockImplementation((request: QueryRequest | null) => {
    if (!request) return fallback;
    return byStream[request.stream] ?? fallback;
  });
}

function resetStores(): void {
  useScope.setState({ fleetId: "zypp-del", deviceId: null, region: null, range: "6h", tick: 0 });
  useDashboard.setState((prev) => ({ dashboard: { ...prev.dashboard, panels: [] } }));
}

describe("LedgerChrome", () => {
  beforeEach(() => {
    resetStores();
    mockedUseQuery.mockReset();
  });

  it("shows the reporting headline and an honest empty state with nothing tracked", () => {
    setResponder({}, okOutcome({}));
    render(<LedgerChrome />);
    expect(screen.getByText("Fleet held 98.3% reporting this window.")).toBeInTheDocument();
    expect(screen.getByText("No panels with thresholds to watch yet.")).toBeInTheDocument();
    expect(screen.getByText("No panel to show yet")).toBeInTheDocument();
  });

  it("draws the breaching panel as the hero chart, with its breach called out", async () => {
    const panel = makePanel({ title: "Pack temperature", viz: "timeseries", stream: "battery", field: "cell_temp_max_c" });
    const breaching = {
      ...panel,
      options: { ...panel.options, thresholds: [{ value: 60, level: "crit" as const }], useCatalogThresholds: true },
      layouts: { ...panel.layouts, ledger: { x: 0, y: 0, w: 6, h: 7 } },
    };
    useDashboard.setState((prev) => ({ dashboard: { ...prev.dashboard, panels: [breaching] } }));

    const now = Date.now();
    setResponder(
      {
        device_shadow: okOutcome({}),
        battery: okOutcome({
          series: [
            {
              key: "all",
              label: "avg",
              points: [
                [now - 60_000, 50],
                [now, 72],
              ],
              lastAt: now,
              stale: false,
              deviceCount: 10,
              staleCount: 0,
            },
          ],
        }),
      },
      okOutcome({}),
    );

    render(<LedgerChrome />);

    await waitFor(() => expect(screen.getByText(/1 panel crossed a threshold — worst is Pack temperature\./)).toBeInTheDocument());
    expect(screen.getByRole("heading", { level: 2 })).toHaveTextContent("Fleet held 98.3% reporting this window.");
    expect(screen.getByText("Pack temperature")).toBeInTheDocument();
    expect(screen.getByRole("img", { name: "Pack temperature over the window" })).toBeInTheDocument();
    expect(screen.getByText(/critical · 60\.0 °C · first/)).toHaveClass("bg-crit-weak", "rounded-full");
    // A live hero line carries the soft fill; see the stale case in the component.
    expect(document.querySelector("path[data-area]")).not.toBeNull();
  });

  it("a panel removed from the Ledger layout stops being tracked", () => {
    const panel = makePanel({ title: "Pack temperature", viz: "timeseries", stream: "battery", field: "cell_temp_max_c" });
    const hidden = { ...panel, layouts: { ...panel.layouts, ledger: null } };
    useDashboard.setState((prev) => ({ dashboard: { ...prev.dashboard, panels: [hidden] } }));
    setResponder({}, okOutcome({}));

    render(<LedgerChrome />);
    expect(screen.getByText("No panels with thresholds to watch yet.")).toBeInTheDocument();
  });

  it("shows a fleet health score that is the mean of the four readable signals", () => {
    const now = Date.now();
    const flat = (v: number) => ({
      key: "all",
      label: "avg",
      points: [
        [now - 60_000, v],
        [now, v],
      ] as [number, number][],
      lastAt: now,
      stale: false,
      deviceCount: 10,
      staleCount: 0,
    });
    // battery returns 50 for SOH, SOC and cell temperature alike. Reporting is
    // 1180/1200 = 98.3; thermal headroom = (62-50)/(62-18) = 27.3 -> mean 56.
    setResponder({ battery: okOutcome({ series: [flat(50)] }) }, okOutcome({}));
    render(<LedgerChrome />);
    expect(screen.getByRole("heading", { name: "Fleet health" })).toBeInTheDocument();
    expect(screen.getByRole("img", { name: "Fleet health 56 of 100" })).toBeInTheDocument();
    // 56 is below 60, so the ring is red — while Charge, which is not a verdict, stays neutral grey, never a lookalike of green.
    const ring = screen.getByRole("img", { name: "Fleet health 56 of 100" });
    expect(Array.from(ring.querySelectorAll("circle")).map((c) => c.getAttribute("stroke"))).toContain("var(--color-crit)");
    const charge = screen.getByText("Charge").parentElement!.querySelector("span[aria-hidden] > span") as HTMLElement;
    expect(charge.style.background).toBe("var(--color-muted)");
    expect(screen.getByText("Thermal headroom")).toBeInTheDocument();
  });

  it("leaves unreadable signals out of the score instead of counting them as zero", () => {
    setResponder({ battery: { refreshing: false, result: { status: "error", message: "boom" } as never } }, okOutcome({}));
    render(<LedgerChrome />);
    // Only reporting (98.3) is readable.
    expect(screen.getByRole("img", { name: "Fleet health 98 of 100" })).toBeInTheDocument();
    expect(screen.queryByText("Battery health")).not.toBeInTheDocument();
  });
});

describe("LedgerChrome when the panels with thresholds return nothing", () => {
  beforeEach(() => {
    resetStores();
    mockedUseQuery.mockReset();
  });

  const EMPTY: QueryOutcome = { refreshing: false, result: { status: "empty", reason: "never-reported" } };
  const breaching = (view: "orbit" | "ledger") => {
    const panel = makePanel({ title: "Pack temperature", viz: "timeseries", stream: "battery", field: "cell_temp_max_c" });
    return {
      ...panel,
      options: { ...panel.options, thresholds: [{ value: 60, level: "crit" as const }] },
      layouts: { ...panel.layouts, [view]: { x: 0, y: 0, w: 6, h: 7 } },
    };
  };
  const now = Date.now();
  const hot = okOutcome({
    series: [{ key: "all", label: "avg", points: [[now - 60_000, 50], [now, 72]], lastAt: now, stale: false, deviceCount: 10, staleCount: 0 }],
  });

  it("says they have no data, not that no panel has a threshold", async () => {
    useDashboard.setState((prev) => ({ dashboard: { ...prev.dashboard, panels: [breaching("ledger")] } }));
    setResponder({ battery: EMPTY }, okOutcome({}));
    render(<LedgerChrome />);

    expect(await screen.findByText("The one panel with a threshold returned no data here.")).toBeInTheDocument();
    expect(screen.getByText("No data to chart")).toBeInTheDocument();
    expect(screen.queryByText(/no panels with thresholds/i)).toBeNull();
    expect(screen.queryByText(/Give a panel in this view a threshold/)).toBeNull();
    expect(screen.getByText("Mean of 1 signal")).toBeInTheDocument();
  });

  it("drops the previous project's breach once the panel comes back empty", async () => {
    useDashboard.setState((prev) => ({ dashboard: { ...prev.dashboard, panels: [breaching("ledger")] } }));
    setResponder({ battery: hot }, okOutcome({}));
    const { rerender } = render(<LedgerChrome />);
    await screen.findByText(/1 panel crossed a threshold/);

    setResponder({ battery: EMPTY }, okOutcome({}));
    act(() => useScope.setState({ fleetId: "freight-ind" }));
    rerender(<LedgerChrome />);

    expect(await screen.findByText("The one panel with a threshold returned no data here.")).toBeInTheDocument();
    expect(screen.queryByText(/crossed a threshold/)).toBeNull();
  });
});
