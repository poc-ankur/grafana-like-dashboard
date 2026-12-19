/** OrbitChrome — headline, root-cause card and hero ring, computed over whatever
 *  panels currently sit in Orbit's layout, never stored or editable itself. */

import { render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { QueryOutcome } from "../../../shared/query/useQuery";
import type { QueryRequest } from "../../../shared/query/types";
import { useDashboard } from "../data/dashboardsStore";
import { useScope } from "../../scope/data/scopeStore";
import { makePanel } from "../domain/panelSpec";
import { OrbitChrome } from "./OrbitChrome";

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
      freshness: { lastAt: Date.now(), expectedEverySec: 60, stale: false, staleCount: 59, totalCount: 1200 },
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

describe("OrbitChrome", () => {
  beforeEach(() => {
    resetStores();
    mockedUseQuery.mockReset();
  });

  it("shows a steady headline and the reporting-health ring when nothing is tracked", () => {
    setResponder({}, okOutcome({}));
    render(<OrbitChrome />);
    expect(screen.getByText("Steady — no panels with thresholds to watch yet.")).toBeInTheDocument();
    expect(screen.getByText("Nothing above a threshold right now.")).toBeInTheDocument();
    // 1200 total, 59 stale -> 1141 reporting, 95.08% rounded to one decimal.
    expect(screen.getByRole("img", { name: /95\.1 percent of devices reporting/ })).toBeInTheDocument();
  });

  it("names the breaching panel as the root cause once its probe reports a crit breach", async () => {
    const panel = makePanel({ title: "Pack temperature", viz: "timeseries", stream: "battery", field: "cell_temp_max_c" });
    const breaching = {
      ...panel,
      options: { ...panel.options, thresholds: [{ value: 60, level: "crit" as const }], useCatalogThresholds: true },
      layouts: { ...panel.layouts, orbit: { x: 0, y: 0, w: 6, h: 7 } },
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

    render(<OrbitChrome />);

    await waitFor(() => expect(screen.getByText("Steady, with one warm spot: Pack temperature.")).toBeInTheDocument());
    expect(screen.getByText(/Pack temperature crossed the crit line of 60\.0/)).toBeInTheDocument();
  });

  it("a panel removed from the Orbit layout stops being tracked", () => {
    const panel = makePanel({ title: "Pack temperature", viz: "timeseries", stream: "battery", field: "cell_temp_max_c" });
    const hidden = { ...panel, layouts: { ...panel.layouts, orbit: null } };
    useDashboard.setState((prev) => ({ dashboard: { ...prev.dashboard, panels: [hidden] } }));
    setResponder({}, okOutcome({}));

    render(<OrbitChrome />);
    expect(screen.getByText("Steady — no panels with thresholds to watch yet.")).toBeInTheDocument();
  });

  it("shows fleet-real side stats: avg SOC/SOH from timeseries, charging-now from vehicle mode", () => {
    const now = Date.now();
    const avgSeries = (v: number) => ({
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
    const row = (i: number, value: number, stale = false) => ({
      deviceId: `D${i}`,
      value,
      lastAt: now,
      stale,
      health: "ok",
      model: "m",
      firmware: "f",
      region: "r",
    });
    // "charge" is index 1 of the vehicle mode values; a stale charger must not count.
    setResponder(
      {
        battery: okOutcome({ series: [avgSeries(63)] }),
        vehicle: okOutcome({ rows: [row(1, 1), row(2, 1), row(3, 1, true), row(4, 0)] }),
      },
      okOutcome({}),
    );
    render(<OrbitChrome />);
    expect(screen.getAllByText("63%")).toHaveLength(2);
    expect(screen.getByText("Charging now").nextSibling).toHaveTextContent("2");
    expect(screen.getByText("Reporting target")).toBeInTheDocument();
    expect(screen.getByText("Silent devices").nextSibling).toHaveTextContent("59");
  });

  it("offers a 'View devices' action in the root-cause card", () => {
    setResponder({}, okOutcome({}));
    render(<OrbitChrome />);
    expect(screen.getByRole("button", { name: "View devices" })).toBeInTheDocument();
  });
});
