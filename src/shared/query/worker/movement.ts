/**
 * Where a national freight truck is, and how fast it is going, at time t.
 *
 * Both come from one function so a parked truck reads 0 km/h and a moving one
 * moves: each truck drives a long leg, rests, and drives on, shuttling back and
 * forth along its route. Pure in (device, t), like the rest of the generator.
 */

import type { Device } from "../../catalog/fleet";
import { FREIGHT_ROUTES, type Waypoint } from "../../catalog/routes";
import { fbm, hashString, noiseAt } from "./prng";

const HOUR_MS = 3_600_000;
const DRIVE_MS = 4 * HOUR_MS;
const REST_MS = 45 * 60_000;
const KM_PER_DEG = 111;

export interface Movement {
  lat: number;
  lon: number;
  speedKmph: number;
}

function legKm(a: Waypoint, b: Waypoint): number {
  const east = (b[1] - a[1]) * Math.cos((((a[0] + b[0]) / 2) * Math.PI) / 180);
  return Math.hypot(b[0] - a[0], east) * KM_PER_DEG;
}

const LENGTHS = new Map(
  Object.entries(FREIGHT_ROUTES).map(([name, points]) => [name, points.slice(1).map((p, i) => legKm(points[i]!, p))]),
);

export function movementAt(device: Device, t: number): Movement {
  const points = FREIGHT_ROUTES[device.region]!;
  const legs = LENGTHS.get(device.region)!;
  const total = legs.reduce((sum, km) => sum + km, 0);
  const seed = hashString(`${device.id}|freight`);

  const speed = 46 + noiseAt(seed, 1) * 16;
  const period = DRIVE_MS + REST_MS;
  const u = t + noiseAt(seed, 2) * period * 40;
  const into = u % period;
  const driving = into < DRIVE_MS;
  const km = (speed * (Math.floor(u / period) * DRIVE_MS + Math.min(into, DRIVE_MS))) / HOUR_MS;

  // Out and back: a distance past the far end is measured from it.
  const lap = km % (total * 2);
  let rest = lap <= total ? lap : total * 2 - lap;
  let i = 0;
  while (i < legs.length - 1 && rest > legs[i]!) rest -= legs[i++]!;
  const f = Math.min(rest / legs[i]!, 1);
  const a = points[i]!;
  const b = points[i + 1]!;

  return {
    lat: a[0] + (b[0] - a[0]) * f,
    lon: a[1] + (b[1] - a[1]) * f,
    speedKmph: driving ? Math.max(0, Math.round((speed + (fbm(seed, t / 600_000) - 0.5) * 12) * 10) / 10) : 0,
  };
}
