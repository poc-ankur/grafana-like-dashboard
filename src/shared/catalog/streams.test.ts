/**
 * The stream catalog is the vocabulary every surface reads — the metric
 * picker, panel subtitles, legends, the ask bar and the model prompt. These
 * tests hold it to the bar a Bytebeam engineer would: every field named,
 * described and given a real unit, every range sane, and every stream clear
 * about which devices send it.
 */

import { describe, expect, it } from "vitest";
import { fieldDisplayName, getField, getStream, mqttTopic, sends, STREAMS } from "./streams";

/** Units a fleet operator or firmware engineer reads without a legend. */
const KNOWN_UNITS = new Set([
  "V", "A", "°C", "%", "km/h", "kPa", "msg/s", "ms", "s", "min", "km", "kWh", "W", "kW", "Nm", "rpm", "mV",
  "MB", "dBm", "Wh/km", "kg", "°", "/min", "devices", "faults", "events", "DTCs", "packets", "connections",
  "actions", "cycles",
]);

const numeric = STREAMS.flatMap((s) => s.fields.filter((f) => f.kind === "numeric").map((f) => ({ s, f })));

describe("stream catalog", () => {
  it("names and describes every stream, and says which devices send it", () => {
    for (const s of STREAMS) {
      expect(s.label, s.name).not.toBe("");
      expect(s.description.length, s.name).toBeGreaterThan(20);
      expect(s.deviceClasses.length, s.name).toBeGreaterThan(0);
      expect(s.name, s.name).toMatch(/^[a-z0-9_]+$/);
    }
  });

  it("gives every field a label and a one-line description", () => {
    for (const s of STREAMS) {
      for (const f of s.fields) {
        expect(f.label, `${s.name}.${f.key}`).not.toBe("");
        expect(f.description, `${s.name}.${f.key}`).toBeTruthy();
        expect(f.description!.length, `${s.name}.${f.key}`).toBeLessThan(140);
      }
    }
  });

  // The field description is the one line the panel editor always shows, so it
  // is written for someone who has never seen a CAN bus. The engineering terms
  // live in the stream description, under the editor's Technical details.
  it("writes every field description in plain language, leaving the jargon to the stream", () => {
    const jargon = /\b(BMS|CAN|MCU|VCU|MOSFET|RSSI|DTCs?|HDOP|GNSS|WGS-84|LFP|SPN|FMI|J1939|DBC|MQTT|RAM|CPU|uplink|shadow|heartbeat|geofence|stator|derates?|ingest|schema|dispatch(ed|es)?|telemetry)\b/;
    for (const s of STREAMS) {
      for (const f of s.fields) {
        expect(f.description, `${s.name}.${f.key}`).not.toMatch(jargon);
      }
    }
  });

  it("gives every numeric field a recognised unit (HDOP and the 0/1 online flag are unitless by nature)", () => {
    for (const { s, f } of numeric) {
      const path = `${s.name}.${f.key}`;
      if (path === "gps.hdop" || path === "device_shadow.online") continue;
      expect(f.unit, path).toBeDefined();
      expect(KNOWN_UNITS.has(f.unit!), `${path} → ${f.unit}`).toBe(true);
    }
  });

  it("keeps ranges, resting values and thresholds in order", () => {
    for (const { s, f } of numeric) {
      const path = `${s.name}.${f.key}`;
      if (f.min !== undefined && f.max !== undefined) expect(f.min, path).toBeLessThan(f.max);
      if (f.base !== undefined && f.min !== undefined) expect(f.base, path).toBeGreaterThanOrEqual(f.min);
      if (f.base !== undefined && f.max !== undefined) expect(f.base, path).toBeLessThanOrEqual(f.max);
      if (f.warnAbove !== undefined && f.critAbove !== undefined) expect(f.warnAbove, path).toBeLessThan(f.critAbove);
    }
  });

  it("lists every state an enum field can take", () => {
    for (const s of STREAMS) {
      for (const f of s.fields.filter((x) => x.kind === "enum")) expect(f.values?.length, `${s.name}.${f.key}`).toBeGreaterThan(1);
    }
  });

  it("uses Bytebeam's own names where Bytebeam has one", () => {
    expect(getStream("device_shadow")).toBeDefined();
    expect(getField("device_shadow", "status")?.kind).toBe("enum");
    expect(getStream("action_status")?.label).toBe("Firmware update status");
    expect(getField("action_status", "state")?.values).toEqual(["Scheduled", "Running", "Completed", "Failed"]);
    expect(getStream("uplink_system_stats")).toBeDefined();
  });

  it("publishes each stream on uplink's topic template", () => {
    expect(mqttTopic("battery")).toBe("/tenants/{tenant_id}/devices/{device_id}/events/battery/jsonarray");
  });

  it("reads a field as label and unit together", () => {
    expect(fieldDisplayName(getField("battery", "cell_temp_max_c")!)).toBe("Max cell temperature · °C");
    expect(fieldDisplayName(getField("gps", "hdop")!)).toBe("GPS accuracy");
  });
});

describe("who sends what", () => {
  const scooter = { deviceClass: "two_wheeler" as const };
  const diesel = { deviceClass: "truck_diesel" as const, reefer: false };
  const reeferDiesel = { deviceClass: "truck_diesel" as const, reefer: true };
  const ev = { deviceClass: "truck_ev" as const };
  const broker = { deviceClass: "mqtt_broker" as const };

  it("keeps truck streams off scooters and scooter streams off trucks", () => {
    expect(sends(scooter, getStream("tpms")!)).toBe(false);
    expect(sends(diesel, getStream("battery")!)).toBe(false);
    expect(sends(diesel, getStream("tpms")!)).toBe(true);
  });

  it("sends the reefer stream only from trucks fitted with one", () => {
    expect(sends(diesel, getStream("reefer")!)).toBe(false);
    expect(sends(reeferDiesel, getStream("reefer")!)).toBe(true);
  });

  it("splits the powertrain streams by powertrain", () => {
    expect(sends(diesel, getStream("j1939_engine")!)).toBe(true);
    expect(sends(ev, getStream("j1939_engine")!)).toBe(false);
    expect(sends(ev, getStream("ev_powertrain")!)).toBe(true);
  });

  it("narrows by field where only some senders carry the column", () => {
    const alerts = getStream("alerts")!;
    expect(sends(diesel, alerts, getField("alerts", "low_fuel"))).toBe(true);
    expect(sends(ev, alerts, getField("alerts", "low_fuel"))).toBe(false);
    expect(sends(scooter, getStream("device_shadow")!, getField("device_shadow", "soc_pct"))).toBe(true);
    expect(sends(diesel, getStream("device_shadow")!, getField("device_shadow", "soc_pct"))).toBe(false);
  });

  it("gives every class a device shadow heartbeat, platform nodes included", () => {
    const shadow = getStream("device_shadow")!;
    const online = getField("device_shadow", "online");
    for (const d of [scooter, diesel, ev, broker, { deviceClass: "bess" as const }]) expect(sends(d, shadow, online)).toBe(true);
  });
});
