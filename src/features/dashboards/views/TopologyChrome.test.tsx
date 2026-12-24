/** TopologyChrome — the deterministic fleet graph, its details rail and the
 *  KPI strip. The graph is built from the seeded catalog, never a query; only
 *  the KPI tiles query, so useQuery is mocked. */

import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { useScope } from "../../../shared/scope/scopeStore";
import { TopologyChrome } from "./TopologyChrome";

vi.mock("../../../shared/query/useQuery", () => ({ useQuery: vi.fn() }));
const { useQuery } = await import("../../../shared/query/useQuery");
const mockedUseQuery = vi.mocked(useQuery);

function seriesOutcome(values: number[]) {
  const now = Date.now();
  return {
    refreshing: false,
    result: {
      status: "ok" as const,
      series: [
        {
          key: "all",
          label: "avg",
          points: values.map((v, i) => [now - (values.length - i) * 60_000, v] as [number, number]),
          lastAt: now,
          stale: false,
          deviceCount: 10,
          staleCount: 0,
        },
      ],
      rows: [],
      freshness: { lastAt: now, expectedEverySec: 60, stale: false, staleCount: 0, totalCount: 10 },
      tookMs: 1,
    },
  };
}

beforeEach(() => {
  mockedUseQuery.mockReset();
  mockedUseQuery.mockReturnValue(seriesOutcome([50, 60]));
  useScope.setState({ fleetId: "pilot-pnq", deviceId: null, region: null, range: "6h", tick: 0 });
});

function railCounts() {
  // TopologyChrome renders exactly one list — the selected node's health
  // breakdown — so there is no ambiguity to disambiguate by container.
  return screen.getAllByRole("listitem").map((li) => {
    const [label, count] = within(li).getAllByText(/.+/).map((el) => el.textContent ?? "");
    return { label, count: Number(count) };
  });
}

describe("TopologyChrome", () => {
  it("draws healthy links in the series colour and unhealthy ones in their status colour", () => {
    const { container } = render(<TopologyChrome />);
    const strokes = [...container.querySelectorAll("svg[aria-hidden='true'] > path[vector-effect]")].map((p) => p.getAttribute("stroke"));
    expect(strokes.length).toBeGreaterThan(0);
    for (const s of strokes) {
      expect(["var(--color-accent-mark)", "var(--color-series-1)", "var(--color-warn)", "var(--color-crit)"]).toContain(s);
    }
    expect(strokes).not.toContain("var(--color-line-strong)");
  });

  it("shows the fleet node selected by default, with its device total and health breakdown", () => {
    render(<TopologyChrome />);
    expect(screen.getByRole("button", { name: /Pune pilot/ })).toHaveAttribute("aria-pressed", "true");
    expect(screen.getByRole("heading", { name: "Pune pilot" })).toBeInTheDocument();

    const counts = railCounts();
    expect(counts.map((c) => c.label)).toEqual(["live", "degraded", "stale", "dead"]);
    expect(counts.reduce((sum, c) => sum + c.count, 0)).toBe(40);
  });

  it("clicking a model node selects it, updates the breadcrumb and shows that model's own total", async () => {
    render(<TopologyChrome />);
    const modelButtons = screen.getAllByRole("button").filter((b) => /^EV-2W-/.test(b.textContent ?? ""));
    expect(modelButtons.length).toBeGreaterThan(0);
    const firstModel = modelButtons[0]!;
    const label = firstModel.textContent!.match(/^(EV-2W-\w+)/)![1]!;

    await userEvent.click(firstModel);

    expect(firstModel).toHaveAttribute("aria-pressed", "true");
    expect(screen.getByRole("heading", { name: label })).toBeInTheDocument();
    expect(screen.getByText(`Pune pilot / Pune / ${label}`)).toBeInTheDocument();

    const counts = railCounts();
    const total = counts.reduce((sum, c) => sum + c.count, 0);
    expect(total).toBeGreaterThan(0);
    expect(total).toBeLessThanOrEqual(40);
  });

  it("builds just the fleet node, with an honest zero breakdown, when scope narrows to no devices", () => {
    useScope.setState({ fleetId: "zypp-del", region: "Bengaluru" });
    render(<TopologyChrome />);
    expect(screen.getByRole("heading", { name: "Metro Delivery 2W" })).toBeInTheDocument();
    expect(railCounts().reduce((sum, c) => sum + c.count, 0)).toBe(0);
  });

  it("shows four KPI tiles with their latest value and change from the first reading", () => {
    render(<TopologyChrome />);
    for (const label of ["Average charge", "Pack voltage", "Peak cell temperature", "Average speed"]) {
      expect(screen.getByText(label)).toBeInTheDocument();
    }
    // 50 -> 60 is +20%, on every tile since the mock returns the same series.
    expect(screen.getAllByText("20.0%")).toHaveLength(4);
  });

  it("draws no trend, and no invented change, from fewer than two readings", () => {
    mockedUseQuery.mockReturnValue(seriesOutcome([50]));
    render(<TopologyChrome />);
    expect(screen.queryByText(/^\d+\.\d%$/)).not.toBeInTheDocument();
  });

  it("names the model holding the most unhealthy devices as the likely cause, from catalog health", () => {
    render(<TopologyChrome />);
    expect(screen.getByText(/holds \d+ of the \d+ devices that are degraded, stale or dead/)).toBeInTheDocument();
  });

  it("has a View devices action in the details rail", () => {
    render(<TopologyChrome />);
    expect(screen.getByRole("button", { name: "View devices" })).toBeInTheDocument();
  });

  // Scrolling to the table with no cue left people hunting for where they landed.
  it("View devices scrolls to the devices table and marks it as the place just arrived at", async () => {
    const table = document.createElement("section");
    table.setAttribute("aria-label", "Devices by last reading, row 7, column 1, 7 by 7");
    document.body.append(table);
    render(<TopologyChrome />);
    expect(table).not.toHaveAttribute("data-arrived");

    await userEvent.click(screen.getByRole("button", { name: "View devices" }));

    expect(table).toHaveAttribute("data-arrived");
    expect(table).toHaveFocus();
    table.remove();
  });

  it("colours a KPI only when its field has catalog limits — peak cell temperature, never SOC or speed", () => {
    // 60 °C is over the 55 °C warning line but under the 62 °C critical one.
    render(<TopologyChrome />);
    const value = (label: string) => screen.getByText(label).parentElement!.querySelector("p.font-mono") as HTMLElement;
    expect(value("Peak cell temperature").style.color).toBe("var(--color-warn-ink)");
    expect(value("Average charge").style.color).toBe("var(--color-ink)");
    expect(value("Average speed").style.color).toBe("var(--color-ink)");
  });
});
