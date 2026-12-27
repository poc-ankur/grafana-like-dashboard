/** National freight movement, and proof that older projects did not move. */
import { describe, expect, it } from "vitest";
import { devicesIn } from "../../../src/shared/catalog/fleet";
import { FREIGHT_ROUTES } from "../../../src/shared/catalog/routes";
import { getField } from "../../../src/shared/catalog/streams";
import outline from "../../../src/shared/geo/indiaOutline.json";
import { sampleField } from "./generator";
import { movementAt } from "./movement";

const T = Date.UTC(2026, 0, 15, 8);
const HOUR = 3_600_000;

function inIndia(lat: number, lon: number): boolean {
  return outline.national.some((ring) => {
    let hit = false;
    for (let i = 0, j = ring.length - 2; i < ring.length; j = i, i += 2) {
      const [xi, yi, xj, yj] = [ring[i]!, ring[i + 1]!, ring[j]!, ring[j + 1]!];
      if (yi > lat !== yj > lat && lon < ((xj - xi) * (lat - yi)) / (yj - yi) + xi) hit = !hit;
    }
    return hit;
  });
}

describe("freight routes", () => {
  it("stay inside India all along", () => {
    const outside: string[] = [];
    for (const [name, points] of Object.entries(FREIGHT_ROUTES)) {
      for (let i = 1; i < points.length; i++) {
        const [a, b] = [points[i - 1]!, points[i]!];
        for (let f = 0; f <= 1; f += 0.1) {
          const [lat, lon] = [a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f];
          // Coastal cities sit on the simplified coastline itself.
          const near = [[0, 0], [0.12, 0], [-0.12, 0], [0, 0.12], [0, -0.12]].some(([dy, dx]) => inIndia(lat + dy!, lon + dx!));
          if (!near) outside.push(`${name} ${lat.toFixed(2)},${lon.toFixed(2)}`);
        }
      }
    }
    expect(outside).toEqual([]);
  });
});

describe("freight movement", () => {
  const trucks = devicesIn("freight-ind").slice(0, 60);

  it("reads 0 km/h exactly when the truck is not moving", () => {
    let parked = 0;
    let moving = 0;
    for (const d of trucks) {
      for (let t = T; t < T + 10 * HOUR; t += HOUR / 4) {
        const a = movementAt(d, t);
        const b = movementAt(d, t + 60_000);
        const moved = Math.abs(a.lat - b.lat) + Math.abs(a.lon - b.lon) > 1e-9;
        if (a.speedKmph === 0 && b.speedKmph === 0) {
          expect(moved).toBe(false);
          parked++;
        } else if (a.speedKmph > 0 && b.speedKmph > 0) {
          expect(moved).toBe(true);
          moving++;
        }
      }
    }
    expect(parked).toBeGreaterThan(0);
    expect(moving).toBeGreaterThan(parked);
  });

  it("feeds both GPS and speed", () => {
    const d = trucks[0]!;
    const at = movementAt(d, T);
    expect(sampleField(d, "gps", getField("gps", "lat")!, T, T)).toBe(at.lat);
    expect(sampleField(d, "haul_trip", getField("haul_trip", "speed_kmph")!, T, T)).toBe(at.speedKmph);
  });
});

describe("older projects", () => {
  it.each([
    ["zypp-del", 28.69175350305019, 77.30975638045346],
    ["haul-trk", 13.042002732581338, 79.44363289136874],
    ["pilot-pnq", 18.502464680799747, 73.9126799061941],
  ])("%s keeps its positions", (fleet, lat, lon) => {
    const d = devicesIn(fleet)[0]!;
    expect(sampleField(d, "gps", getField("gps", "lat")!, T, T)).toBe(lat);
    expect(sampleField(d, "gps", getField("gps", "lon")!, T, T)).toBe(lon);
  });

  it("keeps the older trucks' speed", () => {
    const d = devicesIn("haul-trk")[0]!;
    expect(sampleField(d, "haul_trip", getField("haul_trip", "speed_kmph")!, T, T)).toBe(76.89932770990904);
  });
});
