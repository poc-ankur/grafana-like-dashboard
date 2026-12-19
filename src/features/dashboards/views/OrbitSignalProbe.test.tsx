/** OrbitSignalProbe — renders nothing, reports one panel's PanelStats up to
 *  OrbitChrome once its own query resolves. */

import { render } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { QueryOutcome } from "../../../shared/query/useQuery";
import { makePanel } from "../domain/panelSpec";
import type { ScopeContext } from "../domain/panelQuery";
import { OrbitSignalProbe } from "./OrbitSignalProbe";

vi.mock("../../../shared/query/useQuery", () => ({
  useQuery: vi.fn(),
}));

const { useQuery } = await import("../../../shared/query/useQuery");
const mockedUseQuery = vi.mocked(useQuery);

const ctx: ScopeContext = { fleetId: "zypp-del", deviceId: null, region: null, range: "6h", now: Date.now() };

describe("OrbitSignalProbe", () => {
  beforeEach(() => {
    mockedUseQuery.mockReset();
  });

  it("renders nothing", () => {
    mockedUseQuery.mockReturnValue({ result: { status: "loading" }, refreshing: false });
    const spec = makePanel({ title: "Pack temp", viz: "timeseries", stream: "battery", field: "cell_temp_max_c" });
    const { container } = render(<OrbitSignalProbe spec={spec} ctx={ctx} onSignal={vi.fn()} />);
    expect(container).toBeEmptyDOMElement();
  });

  it("does not report a signal while loading", () => {
    mockedUseQuery.mockReturnValue({ result: { status: "loading" }, refreshing: false });
    const spec = makePanel({ title: "Pack temp", viz: "timeseries", stream: "battery", field: "cell_temp_max_c" });
    const onSignal = vi.fn();
    render(<OrbitSignalProbe spec={spec} ctx={ctx} onSignal={onSignal} />);
    expect(onSignal).not.toHaveBeenCalled();
  });

  it("reports PanelStats computed from the resolved series once the query succeeds", () => {
    const outcome: QueryOutcome = {
      refreshing: false,
      result: {
        status: "ok",
        series: [
          {
            key: "all",
            label: "avg",
            points: [[1, 10]],
            lastAt: 1,
            stale: false,
            deviceCount: 5,
            staleCount: 0,
          },
        ],
        rows: [],
        freshness: { lastAt: 1, expectedEverySec: 10, stale: false, staleCount: 0, totalCount: 5 },
        tookMs: 1,
      },
    };
    mockedUseQuery.mockReturnValue(outcome);

    const spec = makePanel({ title: "Pack temp", viz: "timeseries", stream: "battery", field: "cell_temp_max_c" });
    const onSignal = vi.fn();
    render(<OrbitSignalProbe spec={spec} ctx={ctx} onSignal={onSignal} />);

    expect(onSignal).toHaveBeenCalledTimes(1);
    const [panelId, signal] = onSignal.mock.calls[0];
    expect(panelId).toBe(spec.id);
    expect(signal.title).toBe("Pack temp");
    expect(signal.stats.rowCount).toBe(0);
    expect(signal.stats.series[0]?.last).toBe(10);
  });
});
