/**
 * The seeded projects. What matters here is that the tenant mix is the one
 * the research supports, that nothing invented wears a real company's name,
 * that the assumed truck tenant says so, and that the story devices and the
 * OTA plan are internally consistent.
 */

import { describe, expect, it } from "vitest";
import { COHORTS, DEVICES, devicesIn, FLEETS, getFleet, otaPlanFor, PLATFORM_NODES, ROLLOUTS, selectDevices } from "./fleet";
import { FREIGHT_ROUTES } from "./routes";

describe("projects", () => {
  it("models several tenants under one platform, plus Bytebeam's own", () => {
    expect(FLEETS.map((f) => f.kind)).toEqual(["two_wheeler", "two_wheeler", "two_wheeler", "truck", "truck", "bess", "platform"]);
    expect(DEVICES.length).toBeGreaterThan(2000);
  });

  // Project names only. The ids (zypp-del, ZYPP-DEL-0001…) predate the
  // rename and stay, because saved dashboards and shared links key on them;
  // the UI shows the fictional name wherever it names a project.
  it("never names a project after a real customer", () => {
    for (const f of FLEETS) expect(f.name).not.toMatch(/zypp|lectrix|micelio|exponent|numeros|evage/i);
  });

  it("labels the truck tenant as an assumption, and only that one", () => {
    expect(FLEETS.filter((f) => f.assumed).map((f) => f.id)).toEqual(["haul-trk"]);
    expect(getFleet("haul-trk")!.operator).toMatch(/not a Bytebeam customer/);
  });

  it("keeps the ids saved dashboards and shared links already use", () => {
    for (const id of ["zypp-del", "lectrix-blr", "pilot-pnq"]) expect(getFleet(id)).toBeDefined();
    expect(devicesIn("zypp-del")[0]!.id).toBe("ZYPP-DEL-0001");
  });

  it("sizes the platform project from its real nodes", () => {
    expect(getFleet("platform")!.size).toBe(PLATFORM_NODES.length);
    expect(devicesIn("platform")).toHaveLength(PLATFORM_NODES.length);
  });
});

describe("device metadata", () => {
  it("tags every device with a rollout cohort, close to the planned mix", () => {
    const fleet = devicesIn("zypp-del");
    const share = (c: string) => fleet.filter((d) => d.cohort === c).length / fleet.length;
    expect(share("A")).toBeGreaterThan(0.02);
    expect(share("A")).toBeLessThan(0.09);
    expect(share("B")).toBeGreaterThan(0.2);
    expect(share("B")).toBeLessThan(0.3);
    for (const d of DEVICES) expect(COHORTS).toContain(d.cohort);
  });

  it("runs a mixed truck fleet split by powertrain, with reefers on some", () => {
    const trucks = devicesIn("haul-trk");
    const ev = trucks.filter((d) => d.powertrain === "electric");
    expect(ev.length).toBeGreaterThan(70);
    expect(ev.length).toBeLessThan(130);
    for (const d of ev) expect(d.deviceClass).toBe("truck_ev");
    expect(trucks.filter((d) => d.reefer).length).toBeGreaterThan(60);
    expect(new Set(trucks.map((d) => d.region))).toEqual(new Set(["Mumbai–Pune", "Delhi–Jaipur", "Bengaluru–Chennai"]));
  });

  it("spreads the national freight trucks over every route", () => {
    const trucks = devicesIn("freight-ind");
    expect(trucks).toHaveLength(300);
    expect(new Set(trucks.map((d) => d.region))).toEqual(new Set(Object.keys(FREIGHT_ROUTES)));
    expect(trucks.some((d) => d.health !== "live")).toBe(true);
  });

  it("filters by cohort", () => {
    const b = selectDevices({ fleetId: "zypp-del", cohort: "B" });
    expect(b.length).toBeGreaterThan(0);
    for (const d of b) expect(d.cohort).toBe("B");
  });
});

describe("story devices", () => {
  it("puts six delivery scooters on hardware B1 into the thermal excursion, plus one storage rack", () => {
    const hot = DEVICES.filter((d) => d.story?.thermal);
    const scooters = hot.filter((d) => d.deviceClass === "two_wheeler");
    expect(scooters).toHaveLength(6);
    for (const d of scooters) {
      expect(d.fleetId).toBe("zypp-del");
      expect(d.model).toBe("EV-2W-B1");
    }
    expect(hot.filter((d) => d.deviceClass === "bess")).toHaveLength(1);
  });

  it("drops about a third of Delhi NCR in the regional dip", () => {
    const fleet = devicesIn("zypp-del");
    const share = fleet.filter((d) => d.story?.regionalDip).length / fleet.length;
    expect(share).toBeGreaterThan(0.3);
    expect(share).toBeLessThan(0.4);
  });

  it("has about 25 Mumbai–Pune trucks in the dead zone right now, 6–12 minutes silent and marked stale", () => {
    const zone = DEVICES.filter((d) => d.story?.deadZone);
    expect(zone).toHaveLength(25);
    for (const d of zone) {
      expect(d.region).toBe("Mumbai–Pune");
      expect(d.health).toBe("stale");
      expect(d.silentForSec).toBeGreaterThanOrEqual(360);
      expect(d.silentForSec).toBeLessThanOrEqual(720);
    }
  });
});

describe("OTA plan", () => {
  it("puts every device that completed update_firmware on the target version", () => {
    for (const d of DEVICES) {
      const plan = otaPlanFor(d);
      const fleet = getFleet(d.fleetId)!;
      if (plan.outcome === "completed" && fleet.kind !== "platform") expect(d.firmware).toBe(ROLLOUTS[fleet.kind].targetVersion);
      if (plan.outcome === "failed") expect(d.firmware).toBe(plan.previousFirmware);
    }
  });

  it("fails cohort B of the scooter rollout at roughly 18%", () => {
    const b = DEVICES.filter((d) => d.deviceClass === "two_wheeler" && d.cohort === "B");
    const failed = b.filter((d) => otaPlanFor(d).outcome === "failed").length / b.length;
    expect(failed).toBeGreaterThan(0.13);
    expect(failed).toBeLessThan(0.23);
  });

  it("has not dispatched the scooters' last cohort yet", () => {
    for (const d of DEVICES.filter((x) => x.deviceClass === "two_wheeler" && x.cohort === "D")) {
      expect(otaPlanFor(d).outcome).toBe("scheduled");
      expect(otaPlanFor(d).dispatchedAgoSec).toBeNull();
    }
  });

  it("only ever completes an update inside the time since its dispatch", () => {
    for (const d of DEVICES) {
      const plan = otaPlanFor(d);
      if (plan.outcome === "completed" || plan.outcome === "failed") expect(plan.durationSec).toBeLessThan(plan.dispatchedAgoSec!);
      if (plan.outcome === "running") expect(plan.durationSec).toBeGreaterThan(plan.dispatchedAgoSec!);
    }
  });
});
