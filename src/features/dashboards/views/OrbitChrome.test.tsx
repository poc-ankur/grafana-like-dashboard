/** OrbitChrome — headline, root-cause card and hero ring, computed over whatever
 *  panels currently sit in Orbit's layout, never stored or editable itself. */

import { act, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { QueryOutcome } from "../../../shared/query/useQuery";
import type { QueryRequest } from "../../../shared/query/types";
import { useDashboard } from "../data/dashboardsStore";
import { useScope } from "../../../shared/scope/scopeStore";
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
    expect(screen.getByText(/Pack temperature crossed the critical limit of 60\.0/)).toBeInTheDocument();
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
      cohort: "A",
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

  // Scrolling to a panel or the root-cause card with no cue left people hunting
  // for where they landed; each destination is now marked once the scroll ends.
  it("Investigate marks the root-cause card as the place just arrived at", async () => {
    setResponder({}, okOutcome({}));
    render(<OrbitChrome />);
    const card = document.getElementById("orbit-root-cause")!;
    expect(card).not.toHaveAttribute("data-arrived");

    await userEvent.click(screen.getByRole("button", { name: /Investigate/ }));

    expect(card).toHaveAttribute("data-arrived");
    expect(card).toHaveFocus();
  });

  it("View devices marks the devices table as the place just arrived at", async () => {
    setResponder({}, okOutcome({}));
    const table = document.createElement("section");
    table.setAttribute("aria-label", "Devices by last reading, row 7, column 1, 7 by 7");
    document.body.append(table);
    render(<OrbitChrome />);

    await userEvent.click(screen.getByRole("button", { name: "View devices" }));

    expect(table).toHaveAttribute("data-arrived");
    table.remove();
  });

  it("offers a 'View devices' action in the root-cause card", () => {
    setResponder({}, okOutcome({}));
    render(<OrbitChrome />);
    expect(screen.getByRole("button", { name: "View devices" })).toBeInTheDocument();
  });

  function seedNodes(count: number, reading: number) {
    const now = Date.now();
    const panels = Array.from({ length: count }, (_, i) => {
      const panel = makePanel({ title: `Pack temperature ${i}`, viz: "timeseries", stream: "battery", field: "cell_temp_max_c" });
      return {
        ...panel,
        options: { ...panel.options, thresholds: [{ value: 60, level: "crit" as const }], useCatalogThresholds: true },
        layouts: { ...panel.layouts, orbit: { x: 0, y: i * 7, w: 6, h: 7 } },
      };
    });
    useDashboard.setState((prev) => ({ dashboard: { ...prev.dashboard, panels } }));
    setResponder(
      {
        device_shadow: okOutcome({}),
        battery: okOutcome({
          series: [
            { key: "all", label: "avg", points: [[now - 60_000, reading], [now, reading]], lastAt: now, stale: false, deviceCount: 10, staleCount: 0 },
          ],
        }),
      },
      okOutcome({}),
    );
  }

  /** Each node's dot position and label box, in the dial's own units. */
  function nodeBoxes(container: HTMLElement) {
    return Array.from(container.querySelectorAll("svg g[transform^='translate']")).map((g) => {
      const [x, y] = /translate\(([\d.]+), ([\d.]+)\)/.exec(g.getAttribute("transform")!)!.slice(1).map(Number);
      const label = g.querySelector("foreignObject")!;
      const n = (name: string) => Number(label.getAttribute(name));
      return { x: x!, y: y!, left: x! + n("x"), right: x! + n("x") + n("width"), top: y! + n("y"), bottom: y! + n("y") + n("height") };
    });
  }

  // Regression: node labels once ran under the headline and the stats. Labels
  // sit beside their dot, pointing away from the centre, and must stay inside
  // the band the two text columns leave free, without covering one another.
  it.each([
    ["breaching", 72],
    ["all clear", 40],
  ])("lays six %s nodes out with side labels that clear the columns and each other", async (_name, reading) => {
    seedNodes(6, reading);
    const { container } = render(<OrbitChrome />);
    await waitFor(() => expect(nodeBoxes(container)).toHaveLength(6));
    const boxes = nodeBoxes(container);
    for (const [i, box] of boxes.entries()) {
      // The label is wholly on the outer side of its dot.
      if (box.x > 500) expect(box.left).toBeGreaterThan(box.x);
      else expect(box.right).toBeLessThan(box.x);
      expect(box.left).toBeGreaterThanOrEqual(90);
      expect(box.right).toBeLessThanOrEqual(950);
      for (const other of boxes.slice(i + 1)) {
        const overlaps = box.left < other.right && other.left < box.right && box.top < other.bottom && other.top < box.bottom;
        expect(overlaps).toBe(false);
      }
    }
  });

  it("shows each panel's full title on its node and marks a healthy node green", async () => {
    seedNodes(1, 40);
    const { container } = render(<OrbitChrome />);
    await waitFor(() => expect(nodeBoxes(container)).toHaveLength(1));
    const node = container.querySelector("svg g[transform^='translate']")!;
    expect(node.querySelector("foreignObject span")).toHaveAttribute("title", "Pack temperature 0");
    expect(node.querySelector("foreignObject span")?.className).not.toContain("truncate");
    expect(Array.from(node.querySelectorAll("circle")).map((c) => c.getAttribute("fill"))).toContain("var(--color-ok)");
  });

  // Regression: the glow was centred on the circle's bottom edge, which sits
  // below the visible half, so the dial had almost no depth.
  it("centres the dial's glow on the gauge", () => {
    setResponder({}, okOutcome({}));
    const { container } = render(<OrbitChrome />);
    const glow = container.querySelector("radialGradient")!;
    expect(glow.getAttribute("cy")).toBe("50%");
  });

  it("sizes a long headline down and leaves a short one large", async () => {
    setResponder({}, okOutcome({}));
    const { unmount } = render(<OrbitChrome />);
    expect(screen.getByRole("heading", { level: 2 })).toHaveAttribute("data-size", "long");
    unmount();

    seedNodes(1, 40);
    render(<OrbitChrome />);
    await waitFor(() => expect(screen.getByRole("heading", { level: 2 })).toHaveTextContent("Steady across 1 tracked panel."));
    expect(screen.getByRole("heading", { level: 2 })).toHaveAttribute("data-size", "short");
  });

  it("colours Breaches red for a critical breach and green when everything is clear — and leaves SOC neutral", async () => {
    const panel = makePanel({ title: "Pack temperature", viz: "timeseries", stream: "battery", field: "cell_temp_max_c" });
    const breaching = {
      ...panel,
      options: { ...panel.options, thresholds: [{ value: 60, level: "crit" as const }], useCatalogThresholds: true },
      layouts: { ...panel.layouts, orbit: { x: 0, y: 0, w: 6, h: 7 } },
    };
    useDashboard.setState((prev) => ({ dashboard: { ...prev.dashboard, panels: [breaching] } }));
    const now = Date.now();
    const at = (v: number) => ({
      key: "all", label: "avg", points: [[now - 60_000, v], [now, v]] as [number, number][], lastAt: now, stale: false, deviceCount: 10, staleCount: 0,
    });
    setResponder({ device_shadow: okOutcome({}), battery: okOutcome({ series: [at(72)] }) }, okOutcome({}));
    const { unmount } = render(<OrbitChrome />);
    const value = (label: string) => screen.getByText(label).parentElement!.querySelector("span.font-mono") as HTMLElement;
    await waitFor(() => expect(value("Breaches").style.color).toBe("var(--color-crit-ink)"));
    expect(value("Average charge").style.color).toBe("var(--color-ink)");
    unmount();

    setResponder({ device_shadow: okOutcome({}), battery: okOutcome({ series: [at(40)] }) }, okOutcome({}));
    render(<OrbitChrome />);
    await waitFor(() => expect(value("Breaches").style.color).toBe("var(--color-ok-ink)"));
  });

  it("colours the reporting arc by the shared rule: amber at 95%, not the brand colour", () => {
    // 1200 devices, 59 silent -> 95.1% reporting: below the 99.5% target, above 90%.
    setResponder({}, okOutcome({}));
    const { container } = render(<OrbitChrome />);
    const strokes = Array.from(container.querySelectorAll("svg path")).map((p) => p.getAttribute("stroke"));
    expect(strokes).toContain("var(--color-warn)");
  });

  it("marks the gauge's arc and knob to sweep in on load, up to the reading", () => {
    // 1141 of 1200 reporting -> 95.08% of a half turn.
    setResponder({}, okOutcome({}));
    const { container } = render(<OrbitChrome />);
    const arcs = Array.from(container.querySelectorAll("path.orbit-gauge-sweep"));
    expect(arcs).toHaveLength(2);
    for (const arc of arcs) expect(arc).toHaveAttribute("pathLength", "1");
    const knob = container.querySelector<SVGGElement>("g.orbit-gauge-knob")!;
    expect(parseFloat(knob.style.getPropertyValue("--sweep"))).toBeCloseTo(-180 * (1141 / 1200), 3);
    expect(knob.querySelector("circle")).not.toBeNull();
  });
});

// Share is parked behind SHOW_SHARE (src/app/featureFlags.ts); Investigate stays.
describe("OrbitChrome — Share button flag", () => {
  beforeEach(() => {
    resetStores();
    mockedUseQuery.mockReset();
  });

  it("hides Share while SHOW_SHARE is off but keeps Investigate", () => {
    setResponder({}, okOutcome({}));
    render(<OrbitChrome />);
    expect(screen.queryByRole("button", { name: "Share" })).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Investigate/ })).toBeInTheDocument();
  });
});

describe("OrbitChrome when the panels with thresholds return nothing", () => {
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

  it("does not call the fleet steady or clear", async () => {
    useDashboard.setState((prev) => ({ dashboard: { ...prev.dashboard, panels: [breaching("orbit")] } }));
    setResponder({ battery: EMPTY }, okOutcome({}));
    render(<OrbitChrome />);

    expect(await screen.findByRole("heading", { level: 2, name: "The one panel with a threshold returned no data here." })).toBeInTheDocument();
    expect(screen.queryByText(/Steady/)).toBeNull();
    expect(screen.queryByText("Nothing above a threshold right now.")).toBeNull();
  });

  it("drops the previous project's breach once the panel comes back empty", async () => {
    useDashboard.setState((prev) => ({ dashboard: { ...prev.dashboard, panels: [breaching("orbit")] } }));
    setResponder({ battery: hot }, okOutcome({}));
    const { rerender } = render(<OrbitChrome />);
    await screen.findByRole("heading", { level: 2, name: /Pack temperature/ });

    setResponder({ battery: EMPTY }, okOutcome({}));
    act(() => useScope.setState({ fleetId: "freight-ind" }));
    rerender(<OrbitChrome />);

    expect(await screen.findByRole("heading", { level: 2, name: "The one panel with a threshold returned no data here." })).toBeInTheDocument();
  });
});
