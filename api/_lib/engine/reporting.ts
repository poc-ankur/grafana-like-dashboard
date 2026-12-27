/**
 * When a device reports, and when it is connected.
 *
 * These are two different questions, and the difference is the point. uplink
 * buffers to memory or disk while the network is down and replays on reconnect
 * (docs/research/bytebeam.md §2.5), so a short outage leaves the device's stream
 * data complete, only late — but the platform still saw the MQTT connection
 * drop, and the heartbeat age still climbed. A vehicle that is switched off
 * overnight, on the other hand, produces no data at all.
 *
 * - `dataGapStart`: is there no data for this instant, as seen from now?
 *   (A device's current silence, and ignition-off nights.)
 * - `disconnectedSince`: was the device disconnected at this instant?
 *   (All of the above, plus outages that were later backfilled.)
 *
 * Every rule is a pure function of (device, t, now), like the rest of the
 * generator, so any window can be asked for directly and always answers the
 * same.
 */

import type { Device } from "../../../src/shared/catalog/fleet.js";
import { hashString, noiseAt } from "./prng.js";

const MIN_MS = 60_000;
const HOUR_MS = 3_600_000;
const DAY_MS = 86_400_000;
const IST_OFFSET_MS = 5.5 * HOUR_MS;

/** Heartbeat-age thresholds, in the spirit of Bytebeam's Device Pulse buckets. */
export const ONLINE_WITHIN_MS = 3 * MIN_MS;
export const STALE_WITHIN_MS = 10 * MIN_MS;

/** Story 2 — the regional connectivity dip, relative to now. */
export const REGIONAL_DIP = { startAgoMs: 3 * HOUR_MS, endAgoMs: 2 * HOUR_MS + 20 * MIN_MS } as const;
/** Story 6 — the project whose vehicles are switched off overnight. */
export const OVERNIGHT_FLEET = "lectrix-blr";

function jitter(device: Device, key: string, maxMs: number): number {
  return noiseAt(hashString(`${device.id}|${key}`), 1) * maxMs;
}

/** This device's dip window as epoch ms — each device drops and recovers a
 *  few minutes apart, as real outages do. */
export function dipWindow(device: Device, now: number): { start: number; end: number } | null {
  if (!device.story?.regionalDip) return null;
  return {
    start: now - REGIONAL_DIP.startAgoMs + jitter(device, "dip-start", 4 * MIN_MS),
    end: now - REGIONAL_DIP.endAgoMs + jitter(device, "dip-end", 4 * MIN_MS),
  };
}

/**
 * Story 6: commuter scooters are parked with the ignition off from about 23:00–
 * 24:00 IST until 05:30–06:30 IST. Returns when this night's silence began, or
 * null if the device is awake at t.
 */
export function overnightStart(device: Device, t: number): number | null {
  if (device.fleetId !== OVERNIGHT_FLEET) return null;
  const startMin = 23 * 60 + Math.floor(jitter(device, "night-start", 59 * MIN_MS) / MIN_MS);
  const endMin = 5 * 60 + 30 + Math.floor(jitter(device, "night-end", 59 * MIN_MS) / MIN_MS);
  const ist = t + IST_OFFSET_MS;
  const dayStart = Math.floor(ist / DAY_MS) * DAY_MS;
  const minuteOfDay = (ist - dayStart) / MIN_MS;
  if (minuteOfDay >= startMin) return dayStart + startMin * MIN_MS - IST_OFFSET_MS;
  if (minuteOfDay < endMin) return dayStart - DAY_MS + startMin * MIN_MS - IST_OFFSET_MS;
  return null;
}

/** Epoch ms of this device's newest reading that exists as of now. */
export function lastSeenAt(device: Device, now: number): number {
  const silent = now - device.silentForSec * 1000;
  const night = overnightStart(device, now);
  return night !== null ? Math.min(silent, night) : silent;
}

/**
 * When this device last had a row at or before `to`. Usually its last reading
 * or `to` itself — but a window that ends inside a gap (a commuter scooter
 * parked overnight) ends at the gap's start: the device sent nothing after
 * that, so nothing may invent a reading at `to`.
 */
export function lastReadingBy(device: Device, to: number, now: number): number {
  const at = Math.min(lastSeenAt(device, now), to);
  return dataGapStart(device, at, now) ?? at;
}

/** When the gap containing t began, or null if the device has data at t. */
export function dataGapStart(device: Device, t: number, now: number): number | null {
  const last = lastSeenAt(device, now);
  if (t > last) return last;
  return overnightStart(device, t);
}

/**
 * Truck dead zones on the Mumbai–Pune ghat section, in the past: each truck
 * on that corridor goes through a tunnel stretch roughly every 100 minutes and
 * loses signal for 4–8 minutes. The data is backfilled afterwards, so only the
 * connection record shows it.
 */
function pastDeadZoneStart(device: Device, t: number): number | null {
  if (device.fleetId !== "haul-trk" || device.region !== "Mumbai–Pune") return null;
  const cycle = 100 * MIN_MS;
  const phase = jitter(device, "zone-phase", cycle);
  const length = 4 * MIN_MS + jitter(device, "zone-len", 4 * MIN_MS);
  const into = (t + phase) % cycle;
  return into < length ? t - into : null;
}

/** When the device's connection dropped, if it was disconnected at t. */
export function disconnectedSince(device: Device, t: number, now: number): number | null {
  const gap = dataGapStart(device, t, now);
  if (gap !== null) return gap;
  const dip = dipWindow(device, now);
  if (dip && t >= dip.start && t <= dip.end) return dip.start;
  return pastDeadZoneStart(device, t);
}

export type Connectivity = "online" | "stale" | "offline";

/** Device Pulse, at instant t: how old was the device's last heartbeat? */
export function connectivityAt(device: Device, t: number, now: number): Connectivity {
  const since = disconnectedSince(device, t, now);
  if (since === null) return "online";
  const age = t - since;
  if (age <= ONLINE_WITHIN_MS) return "online";
  if (age <= STALE_WITHIN_MS) return "stale";
  return "offline";
}
