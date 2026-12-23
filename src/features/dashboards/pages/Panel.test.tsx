/**
 * What a panel says about its own data: the field's label and unit in the
 * subtitle rather than a raw `stream.field`, the raw name and description one
 * hover away, the cohort a panel is pinned to, and the aggregation actually
 * applied. useQuery is mocked — it records the request the panel sends and
 * returns whatever result the test sets.
 */

import { render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { makePanel } from "../domain/panelSpec";
import { makeTrack } from "../../../test/trackFactory";
import { useScope } from "../../../shared/scope/scopeStore";
import { Panel } from "./Panel";
import type { QueryRequest } from "../../../shared/query/types";

const query = vi.hoisted(() => ({ requests: [] as unknown[], result: { status: "loading" } as unknown }));
vi.mock("../../../shared/query/useQuery", () => ({
  useQuery: (request: unknown) => {
    if (request) query.requests.push(request);
    return { result: query.result, refreshing: false };
  },
}));

beforeEach(() => {
  query.requests = [];
  query.result = { status: "loading" };
  useScope.setState({ fleetId: "zypp-del", deviceId: null, region: null, range: "6h", tick: 0 });
});

const firstRequest = () => query.requests[0] as QueryRequest;

describe("Panel header", () => {
  it("names the field by label and unit, with the aggregation and grouping", () => {
    const spec = makePanel({ title: "Pack temperature", viz: "timeseries", stream: "battery", field: "cell_temp_max_c", aggregation: "max", groupBy: "model" });
    render(<Panel spec={spec} />);
    expect(screen.getByText("Max cell temperature (°C) · maximum by model")).toBeInTheDocument();
  });

  it("keeps the raw stream.field and the field's description in the tooltip", () => {
    const spec = makePanel({ title: "Pack temperature", viz: "timeseries", stream: "battery", field: "cell_temp_max_c", aggregation: "max" });
    render(<Panel spec={spec} />);
    const subtitle = screen.getByText("Max cell temperature (°C) · maximum");
    expect(subtitle).toHaveAttribute("title", expect.stringContaining("battery.cell_temp_max_c — Temperature of the hottest part of the battery."));
  });

  it("says which cohort a pinned panel reads", () => {
    const spec = makePanel({ title: "Cohort B · failed", viz: "stat", stream: "action_status", field: "failed", aggregation: "sum", cohort: "B" });
    render(<Panel spec={spec} />);
    expect(screen.getByText("Failed (devices) · total · cohort B")).toBeInTheDocument();
  });

  it("names the device instead of the aggregation under device scope", () => {
    useScope.setState({ deviceId: "HAUL-TRK-0001" });
    const spec = makePanel({ title: "Tyres", viz: "timeseries", stream: "tpms", field: "tyre_pressure_min_kpa" });
    render(<Panel spec={spec} />);
    expect(screen.getByText("Lowest tyre pressure (kPa) · HAUL-TRK-0001")).toBeInTheDocument();
  });

  it("labels a connectivity panel with the sum it draws, whatever aggregation the spec carries", () => {
    // Regression: the Worker always sums a platform-computed stream, but the
    // subtitle printed the spec's own aggregation ("· avg") over a sum.
    const spec = makePanel({ title: "Offline", viz: "timeseries", stream: "connectivity", field: "devices_offline" });
    spec.query.aggregation = "avg";
    render(<Panel spec={spec} />);
    expect(screen.getByText("Devices offline (devices) · total")).toBeInTheDocument();
  });
});

describe("Panel request", () => {
  it("sends the panel's cohort filter", () => {
    const spec = makePanel({ title: "B", viz: "stat", stream: "action_status", field: "failed", aggregation: "sum", cohort: "B" });
    render(<Panel spec={spec} />);
    expect(firstRequest().cohort).toBe("B");
  });

  it("sends no cohort for an unfiltered panel", () => {
    const spec = makePanel({ title: "All", viz: "stat", stream: "action_status", field: "failed", aggregation: "sum" });
    render(<Panel spec={spec} />);
    expect(firstRequest().cohort).toBeUndefined();
  });
});

describe("Panel — no devices", () => {
  it("offers no Clear filters button when the scope bar has nothing to clear", () => {
    // Regression: a cohort-pinned panel on a project with no devices in that
    // cohort offered Clear filters, which only clears the region — already
    // empty — so the button did nothing.
    query.result = { status: "empty", reason: "no-devices" };
    const spec = makePanel({ title: "B", viz: "stat", stream: "action_status", field: "failed", aggregation: "sum", cohort: "B" });
    render(<Panel spec={spec} />);
    expect(screen.getByText("No devices match these filters")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Clear filters" })).toBeNull();
  });

  it("offers Clear filters when a region is narrowing the scope", () => {
    useScope.setState({ region: "Pune" });
    query.result = { status: "empty", reason: "no-devices" };
    const spec = makePanel({ title: "Temp", viz: "timeseries", stream: "battery", field: "cell_temp_max_c" });
    render(<Panel spec={spec} />);
    expect(screen.getByRole("button", { name: "Clear filters" })).toBeInTheDocument();
  });
});

describe("Map panel", () => {
  const spec = makePanel({ title: "Positions", viz: "map", stream: "gps", field: "hdop" });

  it("names what colours it, and offers no Explain", () => {
    query.result = { status: "ok", series: [], rows: [], freshness: { lastAt: Date.now(), expectedEverySec: 30, stale: false, staleCount: 0, totalCount: 0 }, tookMs: 1 };
    render(<Panel spec={spec} />);
    expect(screen.getByText("Device health")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Explain" })).not.toBeInTheDocument();
    expect(firstRequest().mode).toBe("track");
  });

  it("words the never-reported empty for GPS", () => {
    query.result = { status: "empty", reason: "never-reported" };
    render(<Panel spec={spec} />);
    expect(screen.getByText("No GPS from this project")).toBeInTheDocument();
  });
});

// Regression: a track result carries no series or rows, so the shell read it as
// "every device silent" and the map never appeared.
describe("Map panel with a track", () => {
  it("draws the map, silent devices included", () => {
    const track = makeTrack({ devices: [{ id: "A", value: 1, reporting: false }] });
    query.result = { status: "ok", series: [], rows: [], track, freshness: { lastAt: Date.now(), expectedEverySec: 30, stale: true, staleCount: 1, totalCount: 1 }, tookMs: 1 };
    render(<Panel spec={makePanel({ title: "Positions", viz: "map", stream: "gps", field: "hdop" })} />);
    expect(screen.getByRole("group", { name: /1 devices, 1 not reporting/ })).toBeInTheDocument();
  });
});
