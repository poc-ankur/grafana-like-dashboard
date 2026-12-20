import { describe, expect, it } from "vitest";
import { makePanel } from "./panelSpec";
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
