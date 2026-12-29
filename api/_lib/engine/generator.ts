/**
 * Telemetry generator.
 *
 * Values are a pure function of (device, stream, field, timestamp) — there is
 * no stored history and no sequence state. That means any window can be queried
 * directly, the same window always returns the same numbers, and a reload
 * regenerates rather than restores. Telemetry is therefore never persisted.
 *
 * The scripted stories (docs/research/mock-data-plan.md §3) are part of that
 * function too, anchored relative to "now" so they always sit inside the
 * default 6h window: a story is a property of specific devices and times, not
 * a mode the generator is switched into.
 */

import { getFleet, otaPlanFor, ROLLOUTS, type Device } from "../../../src/shared/catalog/fleet.js";
import { getField, getStream, sends, type FieldSpec, type StreamSpec } from "../../../src/shared/catalog/streams.js";
import { FREIGHT_FLEET_ID } from "../../../src/shared/catalog/routes.js";
import { cityRider } from "./cityRides.js";
import { movementAt } from "./movement.js";
import { fbm, hashString, noiseAt } from "./prng.js";
import { connectivityAt, dataGapStart, lastSeenAt } from "./reporting.js";
import { platformValue } from "./platform.js";

export { lastSeenAt } from "./reporting.js";

const MIN_MS = 60_000;
const HOUR_MS = 3_600_000;
const DAY_MS = 86_400_000;

/** Story 4: the thermal excursion runs over the last 90 minutes. */
export const THERMAL_WINDOW_MS = 90 * MIN_MS;

function seedFor(device: Device, stream: string, field: string): number {
  return hashString(`${device.id}|${stream}.${field}`);
}

/** A deterministic few percent of devices run hot, so threshold breaches are real. */
export function runsHot(device: Device, stream: string, field: string): boolean {
  if (device.health === "degraded") return true;
  return noiseAt(hashString(`${device.id}|hot|${stream}.${field}`), 7) < 0.03;
}

/** Where a region's devices cluster. Corridors are [from, to]: trucks drive them. */
const REGION_CENTRES: Record<string, readonly [number, number]> = {
  "Delhi NCR": [28.61, 77.21],
  Bengaluru: [12.97, 77.59],
  Pune: [18.52, 73.86],
};
const CORRIDORS: Record<string, readonly [readonly [number, number], readonly [number, number]]> = {
  "Mumbai–Pune": [[19.07, 72.88], [18.52, 73.86]],
  "Delhi–Jaipur": [[28.61, 77.21], [26.91, 75.79]],
  "Bengaluru–Chennai": [[12.97, 77.59], [13.08, 80.27]],
};

function gpsAt(device: Device, axis: 0 | 1, t: number): number {
  if (device.fleetId === FREIGHT_FLEET_ID) {
    const at = movementAt(device, t);
    return axis === 0 ? at.lat : at.lon;
  }
  const rider = cityRider(device);
  if (rider) return rider.placeAt(t)[axis];
  const seed = seedFor(device, "gps", axis === 0 ? "lat" : "lon");
  const corridor = CORRIDORS[device.region];
  if (corridor) {
    // A truck shuttles along its corridor, one leg every ~9 hours.
    const leg = 9 * HOUR_MS;
    const phase = noiseAt(hashString(`${device.id}|leg`), 1) * leg * 2;
    const u = ((t + phase) % (leg * 2)) / leg; // 0..2
    const f = u <= 1 ? u : 2 - u;
    const [a, b] = corridor;
    return a[axis]! + (b[axis]! - a[axis]!) * f + (fbm(seed, t / 600_000) - 0.5) * 0.02;
  }
  const centre = REGION_CENTRES[device.region] ?? [12.93, 77.68];
  const home = (noiseAt(seed, 3) - 0.5) * 0.24;
  return centre[axis]! + home + (fbm(seed, t / 240_000) - 0.5) * 0.06;
}

/**
 * One reading. Three components: a duty cycle over the day, wandering noise,
 * and — for hot devices on a thresholded field — an upward drift that actually
 * crosses the warning line. Fields with a declared shape other than "diurnal"
 * replace the duty cycle with that shape.
 */
export function sampleField(
  device: Device,
  stream: string,
  field: FieldSpec,
  t: number,
  now: number,
): number {
  return makeSampler(device, stream, field, now)(t);
}

/**
 * A sampler for one (device, stream, field), with everything that does not
 * depend on t worked out once. An aggregate over 1,200 devices at 360 buckets
 * is 432k samples; hashing three seed strings per sample was most of the
 * Worker's time. Building one sampler per device per query moves that cost
 * out of the inner loop without changing a single value.
 */
export function makeSampler(device: Device, stream: string, field: FieldSpec, now: number): (t: number) => number {
  if (field.kind === "enum") {
    if (stream === "can_faults" && field.key === "mil") return over(watch(device, "can_faults", "active_dtc_count", now), 1);
    return (t) => sampleEnum(device, stream, field, t, now);
  }
  if (field.source === "platform") return (t) => platformValue(device, stream, field.key, t, now);
  if (field.source === "ota") return (t) => otaValue(device, field.key, t, now);
  if (field.source === "alert") return makeAlertSampler(device, field.key, now);
  if (field.source === "connectivity") return (t) => connectivityValue(device, field.key, t, now);
  if (stream === "gps" && (field.key === "lat" || field.key === "lon")) {
    const axis = field.key === "lat" ? 0 : 1;
    return (t) => gpsAt(device, axis, t);
  }
  if (device.fleetId === FREIGHT_FLEET_ID && stream === "haul_trip" && field.key === "speed_kmph") {
    return (t) => movementAt(device, t).speedKmph;
  }
  if (stream === "vehicle" && field.key === "speed_kmph") {
    const rider = cityRider(device);
    if (rider) return rider.speedAt;
  }
  // The shadow mirrors the BMS: one device must never report two SOCs.
  if (stream === "device_shadow" && field.key === "soc_pct") {
    const battery = getField("battery", "soc_pct");
    if (battery) return makeSampler(device, "battery", battery, now);
  }

  const seed = seedFor(device, stream, field.key);
  const base = field.base ?? 50;
  const min = field.min ?? base * 0.5;
  const max = field.max ?? base * 1.5;
  const span = max - min;
  const shape = field.shape ?? "diurnal";

  // Per-device offset so two devices never sit on top of each other, plus a
  // model-level bias — hardware variants genuinely run at different
  // temperatures, and without it a "group by model" chart is three identical
  // lines, which reads as a bug rather than as a finding.
  const offset = (noiseAt(seed, 1) - 0.5) * span * 0.12;
  const modelBias = (noiseAt(hashString(`${device.model}|${stream}.${field.key}`), 3) - 0.5) * span * 0.16;

  // Shape constants, per device.
  const monoStart = base * (0.6 + noiseAt(seed, 5) * 0.8);
  const monoRate = 0.9 + noiseAt(seed, 6) * 0.4;
  const sawPeriod = (10 + noiseAt(seed, 7) * 4) * HOUR_MS;
  const sawPhase = noiseAt(seed, 8) * sawPeriod;
  const stepPhase = noiseAt(seed, 9) * 4 * HOUR_MS;

  const hot = field.warnAbove !== undefined && shape === "diurnal" && runsHot(device, stream, field.key);
  // Where a hot device ends up at "now": a little past the warning line,
  // different per device, and never as far as critical.
  const hotTarget = hot ? field.warnAbove! + 1 + noiseAt(seed, 11) * 3 : 0;
  const thermal = device.story?.thermal === true && field.key === "cell_temp_max_c";
  const thermalTarget = (field.critAbove ?? field.warnAbove ?? max) + (stream === "bess" ? -4 : 3);
  const sohPenalty = device.health === "degraded" && field.key === "soh_pct" ? 14 : 0;

  return (t) => {
    // Wandering noise, one step roughly every 4 minutes of wall clock.
    const wander = (fbm(seed, t / 240_000) - 0.5) * span * 0.14;

    let value: number;
    switch (shape) {
      case "steady":
        value = base + offset * 0.6 + modelBias * 0.5 + wander * 0.5;
        break;
      case "spiky": {
        value = base + offset * 0.5 + wander * 0.4;
        if (noiseAt(seed, Math.floor(t / 120_000)) > 0.96) value += span * 0.35;
        break;
      }
      case "bursty":
        value = burstyCount(device, stream, field, t, now);
        break;
      case "monotonic":
        // Climbs about one cycle a day from a per-device starting point.
        value = monoStart + ((t - Date.UTC(2026, 0, 1)) / DAY_MS) * monoRate;
        break;
      case "sawtooth": {
        // Drains across one 10–14h duty, refills in one step.
        const frac = ((t + sawPhase) % sawPeriod) / sawPeriod;
        value = max - frac * span * 0.92 + wander * 0.15;
        break;
      }
      case "step": {
        // Holds a load for a 4h leg: loaded three legs in four, near-empty otherwise.
        const leg = Math.floor((t + stepPhase) / (4 * HOUR_MS));
        const r = noiseAt(seed, leg);
        value = r < 0.75 ? min + span * (0.32 + r * 0.6) : min + noiseAt(seed, leg + 7) * 500;
        break;
      }
      case "diurnal":
      default: {
        // Duty cycle: fleets are busier in the morning and evening.
        const hourOfDay = ((t % DAY_MS) / HOUR_MS + 5.5) % 24; // shift to IST-ish
        const duty = Math.sin((hourOfDay / 24) * Math.PI * 2 - Math.PI / 2) * 0.5 + 0.5;
        value = base + offset + modelBias + wander + (duty - 0.5) * span * 0.18;
      }
    }

    if (hot) {
      // Climb across the window so the breach is visible as a trend, not a
      // spike. It eases toward a point just past the warning line rather than
      // adding a fixed rise on top of the noise, so it never stacks up to
      // critical: crossing critical is left to the scripted thermal
      // excursion, which then stands out from the background.
      const frac = Math.min(Math.max((t - (now - 6 * HOUR_MS)) / (6 * HOUR_MS), 0), 1);
      if (frac > 0) value += (hotTarget - value) * frac;
    }

    if (thermal) {
      // Story 4 — thermal excursion: past warning and (for the scooters) past
      // critical over the last 90 minutes, ending well above both lines.
      const frac = Math.min(Math.max((t - (now - THERMAL_WINDOW_MS)) / THERMAL_WINDOW_MS, 0), 1);
      value = value + (thermalTarget - value) * frac;
    }

    value -= sohPenalty;

    value = Math.min(Math.max(value, min), max);
    return field.integer ? Math.round(value) : value;
  };
}

/**
 * Small event counts: mostly zero, occasionally a burst. Story 1 lives here:
 * a scooter in cohort B that took firmware 2.6.0 starts raising motor-controller
 * faults the moment the update completes.
 */
function burstyCount(device: Device, stream: string, field: FieldSpec, t: number, now: number): number {
  const seed = seedFor(device, stream, field.key);
  const bucket = Math.floor(t / (5 * MIN_MS));
  const r = noiseAt(seed, bucket);
  let rate = device.health === "degraded" ? 0.12 : 0.04;
  if (field.key === "mcu_fault_count" && badFirmwareAt(device, t, now)) rate = 0.55;
  if (field.key === "persisted_packets") {
    // Buffered packets climb while the connection is down and clear on reconnect.
    return connectivityAt(device, t, now) === "online" ? 0 : Math.min(4800, Math.round(noiseAt(seed, 2) * 800 + 600));
  }
  if (r >= rate) return 0;
  const top = field.max ?? 5;
  return Math.max(1, Math.round((r / rate) * top * 0.6));
}

/** Story 1: is this device running the bad 2.6.0 build on cohort B at t? */
export function badFirmwareAt(device: Device, t: number, now: number): boolean {
  if (device.cohort !== "B" || device.deviceClass !== "two_wheeler") return false;
  const plan = otaPlanFor(device);
  if (plan.outcome !== "completed" || plan.dispatchedAgoSec === null) return false;
  return t >= now - plan.dispatchedAgoSec * 1000 + plan.durationSec * 1000;
}

/* ------------------------------------------------------------ action_status */

export const OTA_STATES = ["Scheduled", "Running", "Completed", "Failed"] as const;

/** When this device's project created its current rollout, ten minutes before
 *  the first phase was triggered. action_status has no rows before it. */
export function rolloutCreatedAt(device: Device, now: number): number {
  const fleet = getFleet(device.fleetId);
  if (!fleet || fleet.kind === "platform") return Infinity;
  const phases = Object.values(ROLLOUTS[fleet.kind].phaseStartedHoursAgo).filter((h): h is number => h !== null);
  return now - Math.max(...phases) * HOUR_MS - 10 * MIN_MS;
}

function otaValue(device: Device, key: string, t: number, now: number): number {
  const plan = otaPlanFor(device);
  const dispatchedAt = plan.dispatchedAgoSec === null ? null : now - plan.dispatchedAgoSec * 1000;
  let state: (typeof OTA_STATES)[number] = "Scheduled";
  let progress = 0;
  let duration = 0;
  let rolledBack = 0;
  if (dispatchedAt !== null && t >= dispatchedAt) {
    const elapsed = t - dispatchedAt;
    const end = plan.durationSec * 1000;
    if (plan.outcome === "completed" && elapsed >= end) {
      state = "Completed";
      progress = 100;
      duration = plan.durationSec;
    } else if (plan.outcome === "failed" && elapsed >= end) {
      state = "Failed";
      progress = plan.failedAtPct;
      duration = plan.durationSec;
      rolledBack = plan.rolledBack && elapsed >= end + 3 * MIN_MS ? 1 : 0;
    } else {
      state = "Running";
      const ceiling = plan.outcome === "failed" ? plan.failedAtPct : 99;
      progress = Math.min((elapsed / end) * (plan.outcome === "failed" ? plan.failedAtPct : 100), ceiling);
      duration = elapsed / 1000;
    }
  }
  switch (key) {
    case "state":
      return OTA_STATES.indexOf(state);
    case "progress_pct":
      return Math.round(progress);
    case "completed":
      return state === "Completed" ? 1 : 0;
    case "failed":
      return state === "Failed" ? 1 : 0;
    case "rolled_back":
      return rolledBack;
    case "duration_s":
      return Math.round(duration);
    default:
      return 0;
  }
}

/* ------------------------------------------------------------------- alerts */

/** A sampler for another field of the same device, built once — so an alert
 *  over 1,200 devices × 360 buckets builds 1,200 inner samplers, not 432k. */
function watch(device: Device, stream: string, key: string, now: number): (t: number) => number {
  const f = getField(stream, key);
  return f ? makeSampler(device, stream, f, now) : () => 0;
}

/** 1 while the watched signal is past its line, else 0. */
const over = (sample: (t: number) => number, line: number) => (t: number) => (sample(t) > line ? 1 : 0);
const under = (sample: (t: number) => number, line: number) => (t: number) => (sample(t) < line ? 1 : 0);
const never = () => 0;

/**
 * Alerts are raised from the signals they watch, at the same instant, so an
 * "over-temperature" count can never disagree with the temperature chart
 * beside it.
 */
function makeAlertSampler(device: Device, key: string, now: number): (t: number) => number {
  const c = device.deviceClass;
  switch (key) {
    case "over_temperature":
      if (c === "two_wheeler") return over(watch(device, "battery", "cell_temp_max_c", now), 55);
      if (c === "truck_diesel") return over(watch(device, "j1939_engine", "coolant_temp_c", now), 100);
      if (c === "truck_ev") return over(watch(device, "ev_powertrain", "pack_temp_max_c", now), 45);
      if (c === "bess") return over(watch(device, "bess", "cell_temp_max_c", now), 45);
      return never;
    case "low_soc":
      if (c === "two_wheeler") return under(watch(device, "battery", "soc_pct", now), 20);
      if (c === "truck_ev") return under(watch(device, "ev_powertrain", "pack_soc_pct", now), 20);
      if (c === "bess") return under(watch(device, "bess", "soc_pct", now), 20);
      return never;
    case "low_fuel":
      return c === "truck_diesel" ? under(watch(device, "j1939_engine", "fuel_level_pct", now), 15) : never;
    case "geofence_breach": {
      // Rare, and held for a 30-minute alert session once open.
      const seed = hashString(`${device.id}|geofence`);
      const rate = c === "two_wheeler" ? 0.004 : 0.01;
      return (t) => (noiseAt(seed, Math.floor(t / (30 * MIN_MS))) < rate ? 1 : 0);
    }
    case "fault_code_active":
      if (c === "two_wheeler") return over(watch(device, "motor", "mcu_fault_count", now), 0);
      return over(watch(device, "can_faults", "active_dtc_count", now), 0);
    default:
      return never;
  }
}

/* ------------------------------------------------------------- connectivity */

function connectivityValue(device: Device, key: string, t: number, now: number): number {
  const state = connectivityAt(device, t, now);
  if (key === "devices_online") return state === "online" ? 1 : 0;
  if (key === "devices_stale") return state === "stale" ? 1 : 0;
  if (key === "devices_offline") return state === "offline" ? 1 : 0;
  return 0;
}

/* -------------------------------------------------------------------- enums */

/** Which of device_shadow.status's states each class can actually be in. */
const STATUS_BY_CLASS: Partial<Record<Device["deviceClass"], readonly string[]>> = {
  two_wheeler: ["active", "idle", "charging", "parked", "fault"],
  truck_diesel: ["active", "idle", "parked", "fault"],
  truck_ev: ["active", "idle", "charging", "parked", "fault"],
  bess: ["active", "idle", "charging", "fault"],
  mqtt_broker: ["active", "fault"],
  ingest_worker: ["active", "fault"],
  action_dispatcher: ["active", "idle", "fault"],
};

/** The state that means "on the move", for the fields that report one. */
const MOVING_STATE: Record<string, string | undefined> = { "device_shadow.status": "active", "vehicle.mode": "ride" };

/** Enum fields resolve to a state index, stable over short stretches of time. */
export function sampleEnum(device: Device, stream: string, field: FieldSpec, t: number, now = t): number {
  const values = field.values ?? [];
  if (values.length === 0) return 0;
  if (field.source === "ota") return otaValue(device, field.key, t, now);
  const seed = seedFor(device, stream, field.key);
  // Hold a state for ~8 minutes, then re-roll.
  const bucket = Math.floor(t / 480_000);
  const r = noiseAt(seed, bucket);
  if (device.health === "degraded" && r < 0.18) return values.indexOf("fault") >= 0 ? values.indexOf("fault") : 0;
  const moving = MOVING_STATE[`${stream}.${field.key}`];
  const rider = moving ? cityRider(device) : null;
  if (rider) {
    if (rider.ridingAt(t)) return values.indexOf(moving!);
    const still = values.filter((value) => value !== moving);
    return values.indexOf(still[Math.min(Math.floor(r * still.length), still.length - 1)]!);
  }
  if (stream === "device_shadow" && field.key === "status") {
    const allowed = STATUS_BY_CLASS[device.deviceClass] ?? values;
    return values.indexOf(allowed[Math.min(Math.floor(r * allowed.length), allowed.length - 1)]!);
  }
  if (stream === "can_faults" && field.key === "mil") return makeSampler(device, stream, field, now)(t);
  if (stream === "reefer" && field.key === "door_open") return r < 0.06 ? 1 : 0;
  return Math.min(Math.floor(r * values.length), values.length - 1);
}

/** Any field, enum or numeric — the single-reading entry point the Worker's
 *  snapshot path calls. Loops should build a sampler once instead. */
export function sampleValue(device: Device, stream: string, field: FieldSpec, t: number, now: number): number {
  return makeSampler(device, stream, field, now)(t);
}

/**
 * Does this device have a row in this stream at t, as seen from now? False
 * across a data gap (current silence, ignition-off nights) and, for
 * action_status, before the rollout existed.
 */
export function hasDataAt(device: Device, stream: StreamSpec, t: number, now: number): boolean {
  if (stream.derived) return true;
  if (dataGapStart(device, t, now) !== null) return false;
  if (stream.name === "action_status" && t < rolloutCreatedAt(device, now)) return false;
  return true;
}

export interface RawSeries {
  points: [number, number][];
  lastAt: number;
}

/** Full-cadence series for one device. Used under device scope, before LTTB. */
export function deviceSeries(
  device: Device,
  streamName: string,
  fieldKey: string,
  from: number,
  to: number,
  now: number,
): RawSeries | null {
  const stream = getStream(streamName);
  const field = getField(streamName, fieldKey);
  if (!stream || !field) return null;

  const step = stream.cadenceSec * 1000;
  const points: [number, number][] = [];

  // Cap the raw point count; a 30-day window at 10s would be 260k points.
  const maxRaw = 20_000;
  const effectiveStep = Math.max(step, Math.ceil((to - from) / maxRaw / step) * step || step);

  let lastAt = 0;
  const sample = makeSampler(device, streamName, field, now);
  for (let t = Math.ceil(from / effectiveStep) * effectiveStep; t <= to; t += effectiveStep) {
    // A gap is skipped, never filled: no point exists where the device sent nothing.
    if (!hasDataAt(device, stream, t, now)) continue;
    points.push([t, sample(t)]);
    lastAt = t;
  }

  return { points, lastAt };
}

/** The share of reporting devices a bucket needs behind it to be drawn. */
export const MIN_CONTRIBUTING_SHARE = 0.5;

/**
 * Bucketed aggregate across many devices.
 *
 * Aggregation happens at the output resolution, not the raw cadence — a
 * 1,200-device fleet over 6 hours is 400 buckets, not 2,160 timestamps per
 * device. Silent devices contribute nothing and are counted separately, so an
 * average is never quietly computed over devices that stopped reporting.
 *
 * A derived stream (connectivity) is a count over every device in scope,
 * reporting or not — that is what it is for — so it always sums.
 */
export function aggregateSeries(
  devices: readonly Device[],
  streamName: string,
  fieldKey: string,
  from: number,
  to: number,
  now: number,
  aggregation: string,
  buckets: number,
): { points: [number, number][]; lastAt: number; staleCount: number } | null {
  const stream = getStream(streamName);
  const field = getField(streamName, fieldKey);
  if (!stream || !field) return null;

  const step = Math.max((to - from) / buckets, stream.cadenceSec * 1000);
  const points: [number, number][] = [];
  let lastAt = 0;
  let staleCount = 0;

  const members = devices.filter((d) => sends(d, stream, field));
  if (!stream.derived) {
    for (const d of members) {
      if (lastSeenAt(d, now) < to - stream.cadenceSec * 3000) staleCount++;
    }
  }
  const effectiveAggregation = stream.derived ? "sum" : aggregation;
  const samplers = members.map((d) => makeSampler(d, streamName, field, now));

  // A bucket is only drawn if at least this share of the reporting devices
  // contributed to it. Without it, the final bucket is built from whichever few
  // devices were heard from most recently (a live device is last heard from
  // seconds before "now", and the window's end can sit a few seconds behind the
  // worker's clock), and a line plunges at its right edge on an average over a
  // sliver of the fleet. Dropping that bucket is the honest choice: no point is
  // better than a misleading one.
  const reporting = devices.length - staleCount;
  const minContributors = Math.max(1, Math.ceil(reporting * MIN_CONTRIBUTING_SHARE));

  for (let t = from; t <= to; t += step) {
    let sum = 0;
    let count = 0;
    let lo = Infinity;
    let hi = -Infinity;
    const samples: number[] = [];
    // An enum's "average" across devices is tallied by state, not summed —
    // there is no such thing as state index 1.6. See below.
    const enumCounts = field.kind === "enum" ? new Map<number, number>() : null;

    for (let i = 0; i < members.length; i++) {
      if (!hasDataAt(members[i]!, stream, t, now)) continue;
      const v = samplers[i]!(t);
      count++;
      if (enumCounts) {
        enumCounts.set(v, (enumCounts.get(v) ?? 0) + 1);
        continue;
      }
      sum += v;
      if (v < lo) lo = v;
      if (v > hi) hi = v;
      if (effectiveAggregation === "p95") samples.push(v);
    }

    if (count < minContributors) continue;

    let value: number;
    if (enumCounts) {
      // The plurality state across the group, for every aggregation choice —
      // averaging or summing category indices would describe a state nobody
      // in the group actually reported. Ties favour the lower index, so the
      // result is deterministic regardless of iteration order.
      let bestValue = 0;
      let bestCount = -1;
      for (const [v, c] of enumCounts) {
        if (c > bestCount || (c === bestCount && v < bestValue)) {
          bestValue = v;
          bestCount = c;
        }
      }
      value = bestValue;
    } else {
      switch (effectiveAggregation) {
        case "min":
          value = lo;
          break;
        case "max":
          value = hi;
          break;
        case "sum":
          value = sum;
          break;
        case "count":
          value = count;
          break;
        case "p95": {
          samples.sort((a, b) => a - b);
          value = samples[Math.min(Math.floor(samples.length * 0.95), samples.length - 1)]!;
          break;
        }
        case "last":
        case "avg":
        default:
          value = sum / count;
      }
    }

    points.push([t, value]);
    lastAt = t;
  }

  return { points, lastAt, staleCount };
}
