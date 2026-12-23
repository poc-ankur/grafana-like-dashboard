import { describe, expect, it } from "vitest";
import type { Device } from "../../../shared/catalog/fleet";
import { buildTopology, layoutTopology, nodeHealthLevel } from "./topologyGraph";

function device(partial: Partial<Device> & { id: string }): Device {
  return { fleetId: "f1", region: "Delhi NCR", model: "EV-2W-A1", firmware: "2.4.1", health: "live", silentForSec: 5, deviceClass: "two_wheeler", cohort: "A", ...partial };
}

describe("buildTopology", () => {
  it("builds one fleet node, one region node, and a node per model/firmware combination", () => {
    const devices = [
      device({ id: "d1", model: "A", firmware: "1.0" }),
      device({ id: "d2", model: "A", firmware: "1.0" }),
      device({ id: "d3", model: "A", firmware: "2.0" }),
      device({ id: "d4", model: "B", firmware: "1.0" }),
    ];
    const nodes = buildTopology("f1", "Fleet One", devices);

    const fleet = nodes.find((n) => n.kind === "fleet")!;
    expect(fleet.deviceCount).toBe(4);
    expect(fleet.label).toBe("Fleet One");

    const regions = nodes.filter((n) => n.kind === "region");
    expect(regions).toHaveLength(1);
    expect(regions[0]!.deviceCount).toBe(4);

    const models = nodes.filter((n) => n.kind === "model");
    expect(models.map((m) => m.label).sort()).toEqual(["A", "B"]);
    expect(models.find((m) => m.label === "A")!.deviceCount).toBe(3);
    expect(models.find((m) => m.label === "B")!.deviceCount).toBe(1);

    const firmwares = nodes.filter((n) => n.kind === "firmware");
    expect(firmwares).toHaveLength(3);
    expect(firmwares.every((f) => f.parentId !== null)).toBe(true);
  });

  it("counts every health class, honestly, even when some are zero", () => {
    const devices = [device({ id: "d1", health: "live" }), device({ id: "d2", health: "dead" })];
    const nodes = buildTopology("f1", "Fleet One", devices);
    const fleet = nodes.find((n) => n.kind === "fleet")!;
    expect(fleet.healthCounts).toEqual({ live: 1, degraded: 0, stale: 0, dead: 1 });
  });

  it("produces the same tree twice in a row for the same input", () => {
    const devices = [device({ id: "d1" }), device({ id: "d2", model: "B" })];
    expect(buildTopology("f1", "Fleet One", devices)).toEqual(buildTopology("f1", "Fleet One", devices));
  });

  it("builds just the fleet node when there are no devices in scope", () => {
    const nodes = buildTopology("f1", "Fleet One", []);
    expect(nodes).toHaveLength(1);
    expect(nodes[0]!.kind).toBe("fleet");
    expect(nodes[0]!.deviceCount).toBe(0);
  });
});

describe("layoutTopology", () => {
  it("spaces siblings evenly across their parent's span, centred within it", () => {
    const devices = [
      device({ id: "d1", model: "A" }),
      device({ id: "d2", model: "B" }),
      device({ id: "d3", model: "C" }),
    ];
    const nodes = buildTopology("f1", "Fleet One", devices);
    const positioned = layoutTopology(nodes);
    const models = positioned.filter((n) => n.kind === "model").sort((a, b) => a.x - b.x);
    expect(models).toHaveLength(3);
    models.forEach((m, i) => expect(m.x).toBeCloseTo([1 / 6, 3 / 6, 5 / 6][i]!, 10));
  });

  it("a single child is centred on its whole parent span", () => {
    const devices = [device({ id: "d1" })];
    const positioned = layoutTopology(buildTopology("f1", "Fleet One", devices));
    const region = positioned.find((n) => n.kind === "region")!;
    expect(region.x).toBeCloseTo(0.5, 5);
  });
});

describe("nodeHealthLevel", () => {
  it("reads ok when every device is live or close to it", () => {
    const node = buildTopology("f1", "F", [device({ id: "d1" }), device({ id: "d2" })])[0]!;
    expect(nodeHealthLevel(node)).toBe("ok");
  });

  it("reads warn once a meaningful share is degraded or a little is unreachable", () => {
    const devices = Array.from({ length: 10 }, (_, i) => device({ id: `d${i}`, health: i < 2 ? "degraded" : "live" }));
    const node = buildTopology("f1", "F", devices)[0]!;
    expect(nodeHealthLevel(node)).toBe("warn");
  });

  it("reads crit once a tenth or more are stale or dead", () => {
    const devices = Array.from({ length: 10 }, (_, i) => device({ id: `d${i}`, health: i < 2 ? "dead" : "live" }));
    const node = buildTopology("f1", "F", devices)[0]!;
    expect(nodeHealthLevel(node)).toBe("crit");
  });

  it("reads ok for an empty node rather than dividing by zero", () => {
    const node = buildTopology("f1", "F", [])[0]!;
    expect(nodeHealthLevel(node)).toBe("ok");
  });
});
