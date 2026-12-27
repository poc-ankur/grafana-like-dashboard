/**
 * The scripted stories (docs/research/mock-data-plan.md §3), plus the
 * guarantees every new stream has to keep: deterministic, inside its declared
 * range, whole numbers where it counts things, and honest about silence.
 *
 * NOW is fixed at an afternoon in IST so the story windows are well clear of
 * the overnight gap; the overnight story picks its own instants.
 */

import { describe, expect, it } from "vitest";
import { DEVICES, devicesIn, getDevice, otaPlanFor, type Device } from "../../../src/shared/catalog/fleet";
import { getField, getStream, sends, STREAMS } from "../../../src/shared/catalog/streams";
import { aggregateSeries, badFirmwareAt, deviceSeries, hasDataAt, makeSampler, rolloutCreatedAt, sampleField, sampleValue, THERMAL_WINDOW_MS } from "./generator";
import { connectivityAt, dataGapStart, disconnectedSince, dipWindow, lastSeenAt, overnightStart, REGIONAL_DIP } from "./reporting";
import { FLUSH_MS, platformValue } from "./platform";

const MIN = 60_000;
const HOUR = 3_600_000;
// 2026-12-20 15:00 IST.
const NOW = Date.UTC(2026, 11, 20, 9, 30);

const live = (fleetId: string, pred: (d: Device) => boolean = () => true) =>
  devicesIn(fleetId).find((d) => d.health === "live" && !d.story?.thermal && pred(d))!;

describe("determinism", () => {
  it("returns identical values for identical inputs, across every new stream", () => {
    for (const s of STREAMS) {
      const device = DEVICES.find((d) => sends(d, s));
      if (!device) continue;
      for (const f of s.fields.filter((x) => x.kind !== "text")) {
        const a = sampleValue(device, s.name, f, NOW - 37 * MIN, NOW);
        const b = sampleValue(device, s.name, f, NOW - 37 * MIN, NOW);
        expect(a, `${s.name}.${f.key}`).toBe(b);
      }
    }
  });

  it("gives the same value through a prepared sampler as through a single call", () => {
    const d = live("zypp-del");
    const f = getField("battery", "cell_temp_max_c")!;
    const sample = makeSampler(d, "battery", f, NOW);
    for (let i = 0; i < 50; i++) expect(sample(NOW - i * 7 * MIN)).toBe(sampleField(d, "battery", f, NOW - i * 7 * MIN, NOW));
  });
});

describe("ranges and units", () => {
  /** Up to n live devices of every class that sends the stream — not the first n in fleet order, which would only ever be one project's. */
  const sendersPerClass = (s: (typeof STREAMS)[number], n: number, liveOnly = true) => {
    const out: Device[] = [];
    for (const cls of s.deviceClasses) {
      out.push(...DEVICES.filter((d) => d.deviceClass === cls && (!liveOnly || d.health === "live") && sends(d, s)).slice(0, n));
    }
    return out;
  };

  it("samples every class a multi-class stream claims", () => {
    const classes = new Set(sendersPerClass(getStream("device_shadow")!, 2).map((d) => d.deviceClass));
    expect(classes).toEqual(new Set(getStream("device_shadow")!.deviceClasses));
  });

  it("keeps every numeric field of every stream inside its declared range, for every class that sends it", () => {
    for (const s of STREAMS) {
      const senders = sendersPerClass(s, 6);
      for (const f of s.fields.filter((x) => x.kind === "numeric" && x.min !== undefined && x.max !== undefined)) {
        for (const d of senders.filter((x) => sends(x, s, f))) {
          for (let i = 0; i < 24; i++) {
            const v = sampleField(d, s.name, f, NOW - i * 15 * MIN, NOW);
            expect(v, `${s.name}.${f.key} on ${d.id}`).toBeGreaterThanOrEqual(f.min!);
            expect(v, `${s.name}.${f.key} on ${d.id}`).toBeLessThanOrEqual(f.max!);
          }
        }
      }
    }
  });

  it("reports whole numbers for every field that counts things", () => {
    for (const s of STREAMS) {
      const senders = sendersPerClass(s, 4, false);
      for (const f of s.fields.filter((x) => x.integer)) {
        for (const d of senders.filter((x) => sends(x, s, f))) {
          for (let i = 0; i < 12; i++) expect(Number.isInteger(sampleField(d, s.name, f, NOW - i * 20 * MIN, NOW)), `${s.name}.${f.key}`).toBe(true);
        }
      }
    }
  });

  it("places scooters in their own city and trucks on their corridor", () => {
    const delhi = live("zypp-del");
    const lat = getField("gps", "lat")!;
    const lon = getField("gps", "lon")!;
    expect(sampleField(delhi, "gps", lat, NOW, NOW)).toBeCloseTo(28.6, 0);
    expect(sampleField(delhi, "gps", lon, NOW, NOW)).toBeCloseTo(77.2, 0);
    const truck = live("haul-trk", (d) => d.region === "Bengaluru–Chennai");
    const truckLon = sampleField(truck, "gps", lon, NOW, NOW);
    expect(truckLon).toBeGreaterThan(77.4);
    expect(truckLon).toBeLessThan(80.4);
  });

  it("mirrors the BMS state of charge into the shadow, so a device never reports two SOCs", () => {
    const d = live("zypp-del");
    expect(sampleField(d, "device_shadow", getField("device_shadow", "soc_pct")!, NOW, NOW)).toBe(
      sampleField(d, "battery", getField("battery", "soc_pct")!, NOW, NOW),
    );
  });
});

describe("stale handling", () => {
  it("has no data after a silent device's last reading, and never fills the gap", () => {
    const dead = DEVICES.find((d) => d.health === "dead" && d.fleetId === "zypp-del")!;
    const series = deviceSeries(dead, "battery", "soc_pct", NOW - 24 * HOUR, NOW, NOW)!;
    const cutoff = lastSeenAt(dead, NOW);
    expect(series.points.length).toBeGreaterThan(0);
    for (const [t] of series.points) expect(t).toBeLessThanOrEqual(cutoff);
  });

  it("counts dead-zone trucks as stale and leaves them out of the aggregate", () => {
    const trucks = devicesIn("haul-trk");
    const out = aggregateSeries(trucks, "haul_trip", "speed_kmph", NOW - HOUR, NOW, NOW, "avg", 60)!;
    const zone = trucks.filter((d) => d.story?.deadZone).length;
    expect(out.staleCount).toBeGreaterThanOrEqual(zone);
  });

  it("does not count a device as stale for a stream it never sends", () => {
    const trucks = devicesIn("haul-trk");
    const cadenceMs = getStream("j1939_engine")!.cadenceSec * 1000;
    const isStale = (d: Device) => lastSeenAt(d, NOW) < NOW - cadenceMs * 3;
    const staleDiesel = trucks.filter((d) => d.powertrain === "diesel" && isStale(d)).length;
    const staleElectric = trucks.filter((d) => d.powertrain === "electric" && isStale(d)).length;
    // Both halves must exist, or the equality below could not tell them apart.
    expect(staleDiesel).toBeGreaterThan(0);
    expect(staleElectric).toBeGreaterThan(0);
    const out = aggregateSeries(trucks, "j1939_engine", "coolant_temp_c", NOW - HOUR, NOW, NOW, "avg", 30)!;
    expect(out.staleCount).toBe(staleDiesel);
  });

  it("has no action_status rows before the rollout existed", () => {
    const d = live("zypp-del");
    const created = rolloutCreatedAt(d, NOW);
    expect(hasDataAt(d, getStream("action_status")!, created - MIN, NOW)).toBe(false);
    expect(hasDataAt(d, getStream("action_status")!, created + MIN, NOW)).toBe(true);
  });
});

describe("story 1 — bad firmware rollout on cohort B", () => {
  const bad = DEVICES.filter((d) => d.deviceClass === "two_wheeler" && d.cohort === "B" && d.health === "live" && otaPlanFor(d).outcome === "completed");

  it("raises motor-controller faults on cohort B scooters only once 2.6.0 lands", () => {
    const f = getField("motor", "mcu_fault_count")!;
    let before = 0;
    let after = 0;
    for (const d of bad.slice(0, 40)) {
      const plan = otaPlanFor(d);
      const landed = NOW - plan.dispatchedAgoSec! * 1000 + plan.durationSec * 1000;
      for (let i = 1; i <= 12; i++) {
        before += badFirmwareAt(d, landed - i * 5 * MIN, NOW) ? 1 : 0;
        after += sampleField(d, "motor", f, landed + i * 5 * MIN, NOW);
      }
    }
    expect(before).toBe(0);
    expect(after).toBeGreaterThan(100);
  });

  it("leaves the healthy canary cohort quiet", () => {
    const f = getField("motor", "mcu_fault_count")!;
    const canary = DEVICES.filter((d) => d.deviceClass === "two_wheeler" && d.cohort === "A" && d.health === "live").slice(0, 40);
    let faults = 0;
    for (const d of canary) for (let i = 0; i < 12; i++) faults += sampleField(d, "motor", f, NOW - i * 5 * MIN, NOW);
    expect(faults).toBeLessThan(60);
  });

  it("reports Failed and then Rolled back for a failed cohort B device", () => {
    const failed = DEVICES.find((d) => d.deviceClass === "two_wheeler" && d.cohort === "B" && otaPlanFor(d).outcome === "failed" && otaPlanFor(d).rolledBack)!;
    const plan = otaPlanFor(failed);
    const end = NOW - plan.dispatchedAgoSec! * 1000 + plan.durationSec * 1000;
    const state = getField("action_status", "state")!;
    expect(state.values![sampleValue(failed, "action_status", state, end - MIN, NOW)]).toBe("Running");
    expect(state.values![sampleValue(failed, "action_status", state, end + MIN, NOW)]).toBe("Failed");
    expect(sampleValue(failed, "action_status", getField("action_status", "rolled_back")!, end + MIN, NOW)).toBe(0);
    expect(sampleValue(failed, "action_status", getField("action_status", "rolled_back")!, end + 5 * MIN, NOW)).toBe(1);
  });

  it("sums to the cohort's real failure count", () => {
    const b = devicesIn("zypp-del").filter((d) => d.cohort === "B");
    const out = aggregateSeries(b, "action_status", "failed", NOW - 10 * MIN, NOW, NOW, "sum", 5)!;
    const reporting = b.filter((d) => otaPlanFor(d).outcome === "failed" && lastSeenAt(d, NOW) >= NOW - 10 * MIN);
    expect(out.points.at(-1)![1]).toBeGreaterThanOrEqual(reporting.length - 3);
    expect(out.points.at(-1)![1]).toBeLessThanOrEqual(reporting.length);
  });
});

describe("story 2 — regional connectivity dip, backfilled", () => {
  const d = live("zypp-del", (x) => x.story?.regionalDip === true);
  const dip = dipWindow(d, NOW)!;
  const mid = (dip.start + dip.end) / 2;

  it("shows the device disconnected, then offline, during the dip", () => {
    expect(disconnectedSince(d, mid, NOW)).toBe(dip.start);
    expect(connectivityAt(d, dip.start + 5 * MIN, NOW)).toBe("stale");
    expect(connectivityAt(d, mid, NOW)).toBe("offline");
    expect(connectivityAt(d, dip.end + 5 * MIN, NOW)).toBe("online");
  });

  it("still has the device's data for the dip — uplink buffered and replayed it", () => {
    expect(dataGapStart(d, mid, NOW)).toBeNull();
    const series = deviceSeries(d, "battery", "soc_pct", dip.start, dip.end, NOW)!;
    expect(series.points.length).toBeGreaterThan(100);
  });

  it("drops the project's online count by about the dipped share", () => {
    const fleet = devicesIn("zypp-del");
    const before = aggregateSeries(fleet, "connectivity", "devices_online", NOW - 3.5 * HOUR, NOW - 3.5 * HOUR, NOW, "sum", 1)!.points[0]![1];
    const during = aggregateSeries(fleet, "connectivity", "devices_online", mid, mid, NOW, "sum", 1)!.points[0]![1];
    expect(before - during).toBeGreaterThan(fleet.length * 0.28);
  });
});

describe("story 3 — ingest spike as the dip's backlog flushes", () => {
  const worker = getDevice("INGEST-BATTERY")!;
  const flushStart = NOW - REGIONAL_DIP.endAgoMs;

  it("runs the battery stream's ingest rate several times above normal right after reconnect", () => {
    const baseline = platformValue(worker, "platform_ingest", "messages_per_sec", NOW - 4 * HOUR, NOW);
    const spike = platformValue(worker, "platform_ingest", "messages_per_sec", flushStart + 30_000, NOW);
    expect(spike / baseline).toBeGreaterThan(2.5);
  });

  it("is back to normal once the flush is over, and dips while devices are away", () => {
    const baseline = platformValue(worker, "platform_ingest", "messages_per_sec", NOW - 4 * HOUR, NOW);
    expect(platformValue(worker, "platform_ingest", "messages_per_sec", flushStart + FLUSH_MS + 10 * MIN, NOW) / baseline).toBeLessThan(1.3);
    expect(platformValue(worker, "platform_ingest", "messages_per_sec", NOW - REGIONAL_DIP.startAgoMs + 20 * MIN, NOW)).toBeLessThan(baseline);
  });

  it("counts MQTT connections from real device connectivity, so brokers lose connections in the dip", () => {
    const broker = getDevice("MQTT-BROKER-1")!;
    const before = platformValue(broker, "mqtt_broker", "connections", NOW - 4 * HOUR, NOW);
    const during = platformValue(broker, "mqtt_broker", "connections", NOW - REGIONAL_DIP.startAgoMs + 20 * MIN, NOW);
    expect(before - during).toBeGreaterThan(30);
  });
});

describe("story 4 — battery thermal excursion", () => {
  const hot = DEVICES.find((d) => d.story?.thermal && d.deviceClass === "two_wheeler")!;
  const f = getField("battery", "cell_temp_max_c")!;

  it("ends past critical, having been ordinary before the window", () => {
    expect(sampleField(hot, "battery", f, NOW, NOW)).toBeGreaterThan(f.critAbove!);
    expect(sampleField(hot, "battery", f, NOW - THERMAL_WINDOW_MS - 30 * MIN, NOW)).toBeLessThan(f.warnAbove!);
  });

  it("is the only B1 scooter past critical — the background hot devices stop near warning", () => {
    const b1 = devicesIn("zypp-del").filter((d) => d.model === "EV-2W-B1" && d.health === "live" && !d.story?.thermal);
    for (const d of b1) expect(sampleField(d, "battery", f, NOW, NOW)).toBeLessThan(f.critAbove!);
  });

  it("raises an over-temperature alert exactly when the temperature is over the line", () => {
    const alert = getField("alerts", "over_temperature")!;
    for (let i = 0; i < 30; i++) {
      const t = NOW - i * 4 * MIN;
      expect(sampleField(hot, "alerts", alert, t, NOW)).toBe(sampleField(hot, "battery", f, t, NOW) > f.warnAbove! ? 1 : 0);
    }
  });

  it("warms one storage rack past warning but not to critical", () => {
    const rack = DEVICES.find((d) => d.story?.thermal && d.deviceClass === "bess")!;
    const bf = getField("bess", "cell_temp_max_c")!;
    const v = sampleField(rack, "bess", bf, NOW, NOW);
    expect(v).toBeGreaterThan(bf.warnAbove!);
    expect(v).toBeLessThan(bf.critAbove!);
  });
});

describe("story 5 — trucks in a dead zone", () => {
  const zone = DEVICES.filter((d) => d.story?.deadZone);

  it("reads them as stale now, never as a live flat line", () => {
    for (const d of zone) {
      const series = deviceSeries(d, "haul_trip", "speed_kmph", NOW - 30 * MIN, NOW, NOW)!;
      expect(series.lastAt).toBeLessThanOrEqual(NOW - 6 * MIN);
      expect(connectivityAt(d, NOW, NOW)).not.toBe("online");
    }
  });

  it("shows earlier tunnel passes as connection drops whose data arrived late", () => {
    const truck = live("haul-trk", (d) => d.region === "Mumbai–Pune");
    let drops = 0;
    for (let t = NOW - 5 * HOUR; t < NOW - HOUR; t += MIN) {
      if (disconnectedSince(truck, t, NOW) !== null) {
        drops++;
        expect(dataGapStart(truck, t, NOW)).toBeNull();
      }
    }
    expect(drops).toBeGreaterThan(5);
  });
});

describe("story 6 — commuter scooters offline overnight", () => {
  const scooter = live("lectrix-blr");
  // 02:00 IST and 13:00 IST on the same day.
  const night = Date.UTC(2026, 11, 19, 20, 30);
  const day = Date.UTC(2026, 11, 20, 7, 30);

  it("has a real gap at night and data by day", () => {
    expect(overnightStart(scooter, night)).not.toBeNull();
    expect(dataGapStart(scooter, night, day)).not.toBeNull();
    expect(dataGapStart(scooter, day - 30 * MIN, day)).toBeNull();
  });

  it("leaves the night out of the series rather than drawing a flat line through it", () => {
    const series = deviceSeries(scooter, "battery", "soc_pct", night - 2 * HOUR, night + 2 * HOUR, day)!;
    for (const [t] of series.points) expect(overnightStart(scooter, t)).toBeNull();
  });

  it("reads the whole project as offline in the small hours", () => {
    const fleet = devicesIn("lectrix-blr");
    const offline = aggregateSeries(fleet, "connectivity", "devices_offline", night, night, day, "sum", 1)!.points[0]![1];
    expect(offline).toBeGreaterThan(fleet.length * 0.9);
  });

  it("does not touch the delivery project, which works through the night", () => {
    expect(overnightStart(live("zypp-del"), night)).toBeNull();
  });
});

describe("connectivity (Device Pulse)", () => {
  it("puts every device in exactly one of online, stale or offline", () => {
    const fleet = devicesIn("pilot-pnq");
    for (const t of [NOW - 5 * HOUR, NOW - HOUR, NOW]) {
      const count = (k: string) => aggregateSeries(fleet, "connectivity", k, t, t, NOW, "sum", 1)!.points[0]![1];
      expect(count("devices_online") + count("devices_stale") + count("devices_offline")).toBe(fleet.length);
    }
  });

  it("counts every device, reporting or not, and excludes nobody", () => {
    const out = aggregateSeries(devicesIn("pilot-pnq"), "connectivity", "devices_offline", NOW - HOUR, NOW, NOW, "avg", 10)!;
    expect(out.staleCount).toBe(0);
  });
});

describe("connectivity under device scope", () => {
  it("reads a dead device as offline once it went quiet, and online while it was still reporting", () => {
    const dead = devicesIn("zypp-del").find((d) => d.health === "dead" && !d.story?.regionalDip)!;
    const offline = getField("connectivity", "devices_offline")!;
    const quiet = lastSeenAt(dead, NOW);
    expect(sampleValue(dead, "connectivity", offline, quiet + 20 * MIN, NOW)).toBe(1);
    expect(sampleValue(dead, "connectivity", offline, quiet - HOUR, NOW)).toBe(0);
  });
});

describe("history outside the story windows", () => {
  it("does not move as now advances", () => {
    // Stories are anchored to now, so a ticker refresh may move them; values
    // well before every story window must not move at all.
    const t = NOW - 30 * HOUR;
    for (const s of STREAMS.filter((x) => !x.derived && x.name !== "action_status")) {
      const device = DEVICES.find((d) => d.health === "live" && !d.story && sends(d, s));
      if (!device) continue;
      for (const f of s.fields.filter((x) => x.kind === "numeric" && x.source !== "platform")) {
        if (!sends(device, s, f)) continue;
        expect(sampleField(device, s.name, f, t, NOW + MIN), `${s.name}.${f.key}`).toBe(sampleField(device, s.name, f, t, NOW));
      }
    }
  });
});
