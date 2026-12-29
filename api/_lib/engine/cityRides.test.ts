/** Bengaluru scooters ride real streets, and every reading about it agrees. */
import { afterEach, describe, expect, it } from "vitest";
import { seedCatalog } from "../../../db/seed/catalog";
import { devicesIn, type Device } from "../../../src/shared/catalog/fleet";
import { CITY_LOOPS, FREIGHT_ROUTES, loadRoutes, type Waypoint } from "../../../src/shared/catalog/routes";
import { getField } from "../../../src/shared/catalog/streams";
import { cityRider } from "./cityRides";
import { sampleValue } from "./generator";
import { overnightStart } from "./reporting";

const MIN = 60_000;
const HOUR = 60 * MIN;
// Midnight to midnight, IST.
const DAY = Date.UTC(2026, 0, 14, 18, 30);
const FLEET = "lectrix-blr";

const read = (d: Device, stream: string, key: string, t: number) => sampleValue(d, stream, getField(stream, key)!, t, t);
const state = (d: Device, stream: string, key: string, t: number) => getField(stream, key)!.values![read(d, stream, key, t)];
const place = (d: Device, t: number): Waypoint => [read(d, "gps", "lat", t), read(d, "gps", "lon", t)];
const km = (a: Waypoint, b: Waypoint) => Math.hypot(a[0] - b[0], (a[1] - b[1]) * Math.cos((a[0] * Math.PI) / 180)) * 111;

function offLoop(at: Waypoint, loop: readonly Waypoint[]): number {
  let nearest = Infinity;
  for (let i = 1; i < loop.length; i++) {
    const [a, b] = [loop[i - 1]!, loop[i]!];
    const [dy, dx] = [b[0] - a[0], b[1] - a[1]];
    const f = Math.min(Math.max(((at[0] - a[0]) * dy + (at[1] - a[1]) * dx) / (dy * dy + dx * dx || 1), 0), 1);
    nearest = Math.min(nearest, km(at, [a[0] + dy * f, a[1] + dx * f]));
  }
  return nearest;
}

describe("city loops", () => {
  it("load ten closed loops inside Bengaluru, apart from the freight routes", () => {
    const loops = CITY_LOOPS.Bengaluru!;
    expect(loops).toHaveLength(10);
    for (const loop of loops) {
      expect(loop[0]).toEqual(loop.at(-1));
      for (const point of loop) expect(km(point, [12.97, 77.59])).toBeLessThan(25);
    }
    expect(Object.keys(FREIGHT_ROUTES).filter((name) => name.includes("/"))).toEqual([]);
  });
});

describe("Bengaluru scooters", () => {
  const scooters = devicesIn(FLEET).slice(0, 60);

  it("are always on one of the loops", () => {
    for (const d of scooters) {
      for (let t = DAY; t < DAY + 24 * HOUR; t += 97 * MIN) {
        expect(Math.min(...CITY_LOOPS.Bengaluru!.map((loop) => offLoop(place(d, t), loop))), d.id).toBeLessThan(0.02);
      }
    }
  });

  it("agree on moving across position, speed, status and mode", () => {
    let riding = 0;
    let parked = 0;
    for (const d of scooters) {
      for (let t = DAY; t < DAY + 24 * HOUR; t += 23 * MIN) {
        const speed = read(d, "vehicle", "speed_kmph", t);
        const moved = km(place(d, t), place(d, t + 1000)) > 1e-6;
        // A ride that starts or ends inside this second is neither.
        if (speed > 0 !== read(d, "vehicle", "speed_kmph", t + 1000) > 0) continue;
        expect(moved, `${d.id} at ${speed} km/h`).toBe(speed > 0);
        const says = [state(d, "device_shadow", "status", t), state(d, "vehicle", "mode", t)];
        if (speed > 0) {
          riding++;
          expect(["active", "fault"]).toContain(says[0]);
          expect(["ride", "fault"]).toContain(says[1]);
        } else {
          parked++;
          expect(says).not.toContain("active");
          expect(says).not.toContain("ride");
        }
      }
    }
    expect(riding).toBeGreaterThan(200);
    expect(parked).toBeGreaterThan(riding);
  });

  it("cover the ground their speed says, with no jumps, even across midnight", () => {
    for (const d of scooters) {
      let last = place(d, DAY - 4 * HOUR);
      for (let t = DAY - 4 * HOUR + MIN; t < DAY + 10 * HOUR; t += MIN) {
        const at = place(d, t);
        expect(km(last, at), d.id).toBeLessThan(0.55); // a minute at 32 km/h
        last = at;
      }
    }
  });

  it("never ride while switched off overnight", () => {
    for (const d of devicesIn(FLEET)) {
      for (let t = DAY - 2 * HOUR; t < DAY + 8 * HOUR; t += 5 * MIN) {
        if (overnightStart(d, t) !== null) expect(cityRider(d)!.ridingAt(t), d.id).toBe(false);
      }
    }
  });

  it("are spread over the city, some out riding, at any daytime moment", () => {
    const fleet = devicesIn(FLEET);
    for (let hour = 8; hour <= 21; hour++) {
      const t = DAY + hour * HOUR;
      const share = fleet.filter((d) => cityRider(d)!.ridingAt(t)).length / fleet.length;
      expect(share, `${hour}:00`).toBeGreaterThan(0.12);
      expect(share, `${hour}:00`).toBeLessThan(0.5);
      const squares = new Set(fleet.map((d) => place(d, t).map((v) => v.toFixed(2)).join()));
      expect(squares.size).toBeGreaterThan(60);
    }
  });
});

describe("without loops", () => {
  afterEach(() => loadRoutes(seedCatalog().routes));

  it("applies only to scooters in a city that has them", () => {
    for (const fleet of ["zypp-del", "pilot-pnq", "haul-trk", "bess-grid"]) {
      expect(devicesIn(fleet).filter((d) => cityRider(d) !== null), fleet).toEqual([]);
    }
  });

  it("a database not yet migrated keeps its scooters near their home point", () => {
    const d = devicesIn(FLEET)[0]!;
    loadRoutes({});
    expect(cityRider(d)).toBeNull();
    expect(km(place(d, DAY), [12.97, 77.59])).toBeLessThan(25);
    expect(read(d, "vehicle", "speed_kmph", DAY)).toBeGreaterThanOrEqual(0);
  });
});
