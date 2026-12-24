/**
 * The registry's one job this proves mechanically: every registered chart
 * type renders, given data that mixes a live and a stale reading, without
 * throwing. The other five states (loading, the three empties, error) are
 * PanelShell's job, proven once, universally, in PanelShell.test.tsx — a
 * Body never even sees them. That split is also why this file lives beside
 * the registry rather than duplicating a loading/empty/error case per type:
 * adding a type here can only ever forget the one state that is actually its
 * own responsibility.
 *
 * Deeper per-type assertions (does the stale value read in a different
 * colour, is it excluded from an aggregate) live beside each component —
 * StatBody.test.tsx, GaugeBody.test.tsx, and so on — because what "handles
 * stale correctly" looks like genuinely differs by chart form.
 */

import { render } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { makeFreshness, makeSeries, makeSnapshotRow, makeStaleSeries } from "../../test/factories";
import { VIZ_GROUPS, VIZ_ICONS, VIZ_IDS, VIZ_REGISTRY } from "./registry";
import { SNAPSHOT_VIZ_IDS } from "./vizIds";
import type { ChartProps } from "./types/shared";

// See TimeseriesBody.test.tsx: uPlot's own async draw throws without a real
// canvas backend, regardless of what this file asserts.
vi.mock("./UplotChart", () => ({ UplotChart: () => null }));

describe("VIZ_REGISTRY", () => {
  it("has exactly one entry per declared viz id, no more and no fewer", () => {
    expect(Object.keys(VIZ_REGISTRY).sort()).toEqual([...VIZ_IDS].sort());
  });

  // The editor's picker is built from these; a type missing from a group would
  // be impossible to choose, and one in two groups would show twice.
  it("places every viz id in exactly one picker group", () => {
    const grouped = VIZ_GROUPS.flatMap((g) => g.types);
    expect([...grouped].sort()).toEqual([...VIZ_IDS].sort());
  });

  it("gives every viz id a picker icon", () => {
    expect(Object.keys(VIZ_ICONS).sort()).toEqual([...VIZ_IDS].sort());
  });

  const baseProps: ChartProps = {
    series: [makeSeries({ key: "live", stale: false }), makeStaleSeries({ key: "dead" })],
    rows: [
      makeSnapshotRow({ deviceId: "LIVE-1", stale: false, extraValues: [12.3] }),
      makeSnapshotRow({ deviceId: "DEAD-1", stale: true, extraValues: [14.1] }),
    ],
    unit: "%",
    decimals: 1,
    thresholds: [],
    stream: "vehicle",
    field: "mode",
    min: 0,
    max: 100,
    onPickDevice: () => {},
    fill: false,
    themeKey: "light",
    outliers: [],
    groupBy: null,
    freshness: makeFreshness({ totalCount: 10, staleCount: 2 }),
    extraFields: ["pack_voltage_v"],
    bandMin: [makeSeries({ key: "live" })],
    bandMax: [makeSeries({ key: "live" })],
    previousRows: [makeSnapshotRow({ deviceId: "LIVE-1", stale: false })],
  };

  it.each(VIZ_IDS)("%s renders a mix of live and stale data without throwing", (id) => {
    const { Body } = VIZ_REGISTRY[id];
    expect(() => render(<Body {...baseProps} />)).not.toThrow();
  });

  it.each(VIZ_IDS)("%s declares a valid mode and field arity", (id) => {
    const def = VIZ_REGISTRY[id];
    expect(["timeseries", "snapshot", "track"]).toContain(def.mode);
    expect([1, 2, "n"]).toContain(def.fieldArity);
    expect(def.label.length).toBeGreaterThan(0);
  });
});

// The assistant decides how to ask for a panel's data without loading the
// charts, so it reads this list instead of the registry.
it("lists the per-device charts exactly as the registry does", () => {
  expect([...SNAPSHOT_VIZ_IDS].sort()).toEqual(VIZ_IDS.filter((id) => VIZ_REGISTRY[id].mode === "snapshot").sort());
});
