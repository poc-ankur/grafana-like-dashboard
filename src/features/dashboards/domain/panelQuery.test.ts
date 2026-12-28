import { describe, expect, it } from "vitest";
import { makePanel, mapOptions } from "./panelSpec";
import { buildPanelRequest, type ScopeContext } from "./panelQuery";

const ctx: ScopeContext = { fleetId: "zypp-del", deviceId: null, region: null, range: "6h", now: 1_000_000 };

describe("buildPanelRequest", () => {
  it("builds a timeseries request for a timeseries viz, fleet-scoped", () => {
    const spec = makePanel({ title: "Pack temp", viz: "timeseries", stream: "battery", field: "cell_temp_max_c" });
    const req = buildPanelRequest(spec, ctx);
    expect(req.mode).toBe("timeseries");
    expect(req.stream).toBe("battery");
    expect(req.fields).toEqual(["cell_temp_max_c"]);
    expect(req.fleetId).toBe("zypp-del");
    expect(req.deviceId).toBeUndefined();
    expect(req.aggregation).toBe("avg");
    expect(req.to - req.from).toBe(6 * 60 * 60_000);
  });

  it("builds a snapshot request for a snapshot-mode viz", () => {
    const spec = makePanel({ title: "Devices", viz: "table", stream: "battery", field: "soc_pct" });
    const req = buildPanelRequest(spec, ctx);
    expect(req.mode).toBe("snapshot");
    expect(req.seriesLimit).toBe(200);
  });

  it("includes extraFields after the primary field, in order", () => {
    const spec = makePanel({
      title: "Radar",
      viz: "radar",
      stream: "battery",
      field: "soc_pct",
      extraFields: ["pack_voltage_v", "pack_current_a"],
    });
    const req = buildPanelRequest(spec, ctx);
    expect(req.fields).toEqual(["soc_pct", "pack_voltage_v", "pack_current_a"]);
  });

  it("drops aggregation and groupBy when a device is in effect", () => {
    const spec = makePanel({ title: "Pack temp", viz: "timeseries", stream: "battery", field: "cell_temp_max_c", groupBy: "model" });
    const req = buildPanelRequest(spec, { ...ctx, deviceId: "ZYPP-DEL-0001" });
    expect(req.deviceId).toBe("ZYPP-DEL-0001");
    expect(req.aggregation).toBeUndefined();
    expect(req.groupBy).toBeUndefined();
  });

  it("a panel pinned to fleet scope ignores the device in context", () => {
    const spec = makePanel({ title: "Fleet SOC", viz: "stat", stream: "battery", field: "soc_pct" });
    const pinned = { ...spec, query: { ...spec.query, scope: "fleet" as const } };
    const req = buildPanelRequest(pinned, { ...ctx, deviceId: "ZYPP-DEL-0001" });
    expect(req.deviceId).toBeUndefined();
  });
});

describe("buildPanelRequest — cohort", () => {
  it("sends a panel's cohort filter to the Worker", () => {
    const spec = makePanel({ title: "B failed", viz: "stat", stream: "action_status", field: "failed", aggregation: "sum", cohort: "B" });
    expect(buildPanelRequest(spec, ctx).cohort).toBe("B");
  });

  it("sends no cohort for an unfiltered panel", () => {
    const spec = makePanel({ title: "All failed", viz: "stat", stream: "action_status", field: "failed", aggregation: "sum" });
    expect(buildPanelRequest(spec, ctx).cohort).toBeUndefined();
  });
});

describe("buildPanelRequest — snapshot rows", () => {
  it("keeps a table to a readable slice", () => {
    const spec = makePanel({ title: "T", viz: "table", stream: "battery", field: "soc_pct" });
    expect(buildPanelRequest(spec, ctx).seriesLimit).toBe(200);
  });

  it.each(["donut", "histogram", "treemap", "funnel", "boxPlot"] as const)("asks for every device for a %s, which is a distribution", (viz) => {
    const spec = makePanel({ title: "D", viz, stream: "device_shadow", field: "status" });
    expect(buildPanelRequest(spec, ctx).seriesLimit).toBeGreaterThanOrEqual(1200);
  });
});

describe("map panels", () => {
  it("ask for the latest position of every device, with no aggregation", () => {
    const spec = makePanel({ title: "m", viz: "map", stream: "haul_trip", field: "speed_kmph", map: { colorBy: "value", size: { stream: "haul_trip", field: "idle_min" } } });
    const request = buildPanelRequest(spec, ctx);
    expect(request).toMatchObject({ mode: "track", maxPoints: 1, fields: ["speed_kmph"], size: { stream: "haul_trip", field: "idle_min" } });
    expect(request.aggregation).toBeUndefined();
  });

  it("colour by health when reading GPS, by value otherwise", () => {
    expect(mapOptions(makePanel({ title: "m", viz: "map", stream: "gps", field: "hdop" })).colorBy).toBe("health");
    expect(mapOptions(makePanel({ title: "m", viz: "map", stream: "battery", field: "soc_pct" })).colorBy).toBe("value");
  });
});

describe("which rows a table asks for", () => {
  it("asks for stale devices first, and no other chart does", () => {
    const request = (viz: "table" | "histogram") => buildPanelRequest(makePanel({ title: "P", viz, stream: "battery", field: "soc_pct" }), ctx);
    expect(request("table").rowOrder).toBe("stale-first");
    expect(request("histogram").rowOrder).toBeUndefined();
  });
});
