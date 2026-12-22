/**
 * Telemetry generator.
 *
 * Values are a pure function of (device, stream, field, timestamp) — there is
 * no stored history and no sequence state. That means any window can be queried
 * directly, the same window always returns the same numbers, and a reload
 * regenerates rather than restores. Telemetry is therefore never persisted.
 */

import type { Device } from "../../catalog/fleet";
import { getField, getStream, type FieldSpec } from "../../catalog/streams";
import { fbm, hashString, noiseAt } from "./prng";

const HOUR_MS = 3_600_000;
const DAY_MS = 86_400_000;

function seedFor(device: Device, stream: string, field: string): number {
  return hashString(`${device.id}|${stream}.${field}`);
}

/** A deterministic few percent of devices run hot, so threshold breaches are real. */
export function runsHot(device: Device, stream: string, field: string): boolean {
  if (device.health === "degraded") return true;
  return noiseAt(hashString(`${device.id}|hot|${stream}.${field}`), 7) < 0.03;
}

/** Epoch ms of this device's last reading. Past this, the device is silent. */
export function lastSeenAt(device: Device, now: number): number {
  return now - device.silentForSec * 1000;
}

/**
 * One reading. Three components: a duty cycle over the day, wandering noise,
 * and — for hot devices on a thresholded field — an upward drift that actually
 * crosses the warning line.
 */
export function sampleField(
  device: Device,
  stream: string,
  field: FieldSpec,
  t: number,
  now: number,
): number {
  const seed = seedFor(device, stream, field.key);
  const base = field.base ?? 50;
  const min = field.min ?? base * 0.5;
  const max = field.max ?? base * 1.5;
  const span = max - min;

  // Duty cycle: fleets are busier in the morning and evening.
  const hourOfDay = ((t % DAY_MS) / HOUR_MS + 5.5) % 24; // shift to IST-ish
  const duty = Math.sin((hourOfDay / 24) * Math.PI * 2 - Math.PI / 2) * 0.5 + 0.5;

  // Per-device offset so two devices never sit on top of each other, plus a
  // model-level bias — hardware variants genuinely run at different
  // temperatures, and without it a "group by model" chart is three identical
  // lines, which reads as a bug rather than as a finding.
  const offset = (noiseAt(seed, 1) - 0.5) * span * 0.12;
  const modelBias = (noiseAt(hashString(`${device.model}|${stream}.${field.key}`), 3) - 0.5) * span * 0.16;

  // Wandering noise, one step roughly every 4 minutes of wall clock.
  const wander = (fbm(seed, t / 240_000) - 0.5) * span * 0.14;

  let value = base + offset + modelBias + wander + (duty - 0.5) * span * 0.18;

  if (field.warnAbove !== undefined && runsHot(device, stream, field.key)) {
    // Climb across the window so the breach is visible as a trend, not a spike.
    const ramp = ((t - (now - 6 * HOUR_MS)) / (6 * HOUR_MS)) * (field.warnAbove - base + 6);
    value += Math.max(ramp, 0);
  }

  if (device.health === "degraded" && field.key === "soh_pct") value -= 14;

  return Math.min(Math.max(value, min), max);
}

/** Enum fields resolve to a state index, stable over short stretches of time. */
export function sampleEnum(device: Device, stream: string, field: FieldSpec, t: number): number {
  const values = field.values ?? [];
  if (values.length === 0) return 0;
  const seed = seedFor(device, stream, field.key);
  // Hold a state for ~8 minutes, then re-roll.
  const bucket = Math.floor(t / 480_000);
  const r = noiseAt(seed, bucket);
  if (device.health === "degraded" && r < 0.18) return values.indexOf("fault") >= 0 ? values.indexOf("fault") : 0;
  return Math.min(Math.floor(r * values.length), values.length - 1);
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

  const silentFrom = lastSeenAt(device, now);
  const step = stream.cadenceSec * 1000;
  const points: [number, number][] = [];

  // Cap the raw point count; a 30-day window at 10s would be 260k points.
  const maxRaw = 20_000;
  const effectiveStep = Math.max(step, Math.ceil((to - from) / maxRaw / step) * step || step);

  let lastAt = 0;
  for (let t = Math.ceil(from / effectiveStep) * effectiveStep; t <= to; t += effectiveStep) {
    if (t > silentFrom) break;
    const v = field.kind === "enum" ? sampleEnum(device, streamName, field, t) : sampleField(device, streamName, field, t, now);
    points.push([t, v]);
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

  const silence = devices.map((d) => lastSeenAt(d, now));
  for (let i = 0; i < devices.length; i++) {
    if (silence[i]! < to - stream.cadenceSec * 3000) staleCount++;
  }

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
    const samples: number[] = aggregation === "p95" ? [] : [];
    // An enum's "average" across devices is tallied by state, not summed —
    // there is no such thing as state index 1.6. See below.
    const enumCounts = field.kind === "enum" ? new Map<number, number>() : null;

    for (let i = 0; i < devices.length; i++) {
      if (t > silence[i]!) continue;
      const d = devices[i]!;
      const v = field.kind === "enum" ? sampleEnum(d, streamName, field, t) : sampleField(d, streamName, field, t, now);
      count++;
      if (enumCounts) {
        enumCounts.set(v, (enumCounts.get(v) ?? 0) + 1);
        continue;
      }
      sum += v;
      if (v < lo) lo = v;
      if (v > hi) hi = v;
      if (aggregation === "p95") samples.push(v);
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
      switch (aggregation) {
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
