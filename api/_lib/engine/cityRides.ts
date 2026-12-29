/**
 * Where a city scooter is, and whether it is riding, at time t.
 *
 * Position, speed and the reported state all come from here, so a parked
 * scooter reads 0 km/h, does not move and never says it is riding. Every ride
 * falls between 06:30 and 23:00 IST, when every commuter scooter is switched on
 * (overnightStart in reporting.ts): one that rode while switched off would
 * wake up somewhere it never travelled to. Pure in (device, t).
 */

import type { Device } from "../../../src/shared/catalog/fleet.js";
import { CITY_LOOPS, type Waypoint } from "../../../src/shared/catalog/routes.js";
import { fbm, hashString, noiseAt } from "./prng.js";

const MIN_MS = 60_000;
const HOUR_MS = 3_600_000;
const DAY_MS = 86_400_000;
const IST_OFFSET_MS = 5.5 * HOUR_MS;
const DAY_START_MS = 6.5 * HOUR_MS;
const RIDING_DAY_MS = 16.5 * HOUR_MS;
const KM_PER_DEG = 111;

export interface CityRider {
  ridingAt(t: number): boolean;
  speedAt(t: number): number;
  placeAt(t: number): Waypoint;
}

/** Kilometres from the start of the loop to each of its points. */
const DISTANCES = new WeakMap<readonly Waypoint[], number[]>();

function distancesOf(loop: readonly Waypoint[]): number[] {
  let along = DISTANCES.get(loop);
  if (!along) {
    let km = 0;
    along = loop.map((point, i) => {
      const before = loop[i - 1] ?? point;
      const east = (point[1] - before[1]) * Math.cos((point[0] * Math.PI) / 180);
      return (km += Math.hypot(point[0] - before[0], east) * KM_PER_DEG);
    });
    DISTANCES.set(loop, along);
  }
  return along;
}

function pointAt(loop: readonly Waypoint[], km: number): Waypoint {
  const along = distancesOf(loop);
  let low = 0;
  let high = along.length - 1;
  while (high - low > 1) {
    const mid = (low + high) >> 1;
    if (along[mid]! <= km) low = mid;
    else high = mid;
  }
  const [a, b] = [loop[low]!, loop[high]!];
  const f = Math.min((km - along[low]!) / (along[high]! - along[low]! || 1), 1);
  return [a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f];
}

function planRides(device: Device, loops: ReadonlyArray<readonly Waypoint[]>): CityRider {
  const seed = hashString(`${device.id}|city-ride`);
  const loop = loops[Math.floor(noiseAt(seed, 1) * loops.length)]!;
  const lap = distancesOf(loop).at(-1)!;
  // All loops share one hub, so each scooter starts somewhere else along its own.
  const startKm = noiseAt(seed, 2) * lap;
  const direction = noiseAt(seed, 3) < 0.5 ? 1 : -1;
  const speed = 18 + noiseAt(seed, 4) * 10;
  // Six to nine rides a day of roughly 25 to 55 minutes, parked in between.
  const rides = 6 + Math.floor(noiseAt(seed, 5) * 4);
  const cycle = RIDING_DAY_MS / rides;
  const ride = cycle * (0.22 + noiseAt(seed, 6) * 0.12);
  const wait = noiseAt(seed, 7) * (cycle - ride);

  const clock = (t: number) => {
    const ist = t + IST_OFFSET_MS;
    const day = Math.floor(ist / DAY_MS);
    const into = Math.min(Math.max(ist - day * DAY_MS - DAY_START_MS, 0), RIDING_DAY_MS);
    const done = Math.min(Math.floor(into / cycle), rides - 1);
    return { day, done, intoRide: into - done * cycle - wait };
  };
  const ridingAt = (t: number) => {
    const { intoRide } = clock(t);
    return intoRide >= 0 && intoRide < ride;
  };

  return {
    ridingAt,
    speedAt: (t) => (ridingAt(t) ? Math.round((speed + (fbm(seed, t / (2 * MIN_MS)) - 0.5) * 8) * 10) / 10 : 0),
    placeAt: (t) => {
      const { day, done, intoRide } = clock(t);
      const ridden = (day * rides + done) * ride + Math.min(Math.max(intoRide, 0), ride);
      const km = (startKm + (direction * speed * ridden) / HOUR_MS) % lap;
      return pointAt(loop, km < 0 ? km + lap : km);
    },
  };
}

const RIDERS = new WeakMap<Device, { loops: ReadonlyArray<readonly Waypoint[]>; rider: CityRider }>();

/** Null for anything but a scooter in a city whose loops are in the catalog. */
export function cityRider(device: Device): CityRider | null {
  const loops = CITY_LOOPS[device.region];
  if (device.deviceClass !== "two_wheeler" || !loops) return null;
  const known = RIDERS.get(device);
  if (known?.loops === loops) return known.rider;
  const rider = planRides(device, loops);
  RIDERS.set(device, { loops, rider });
  return rider;
}
