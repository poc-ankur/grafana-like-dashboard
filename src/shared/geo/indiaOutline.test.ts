/** The bundled boundary must follow the Government of India depiction, so a
 *  regenerated file that drops any of Jammu & Kashmir or Ladakh fails here. */
import { describe, expect, it } from "vitest";
import outline from "./indiaOutline.json";

function inside(lat: number, lon: number): boolean {
  return outline.national.some((ring) => {
    let hit = false;
    for (let i = 0, j = ring.length - 2; i < ring.length; j = i, i += 2) {
      const [xi, yi, xj, yj] = [ring[i]!, ring[i + 1]!, ring[j]!, ring[j + 1]!];
      if (yi > lat !== yj > lat && lon < ((xj - xi) * (lat - yi)) / (yj - yi) + xi) hit = !hit;
    }
    return hit;
  });
}

describe("India outline", () => {
  it.each([
    ["Gilgit", 35.92, 74.31],
    ["Muzaffarabad", 34.37, 73.47],
    ["Aksai Chin", 35.2, 79.3],
    ["Leh", 34.15, 77.58],
    ["Tawang", 27.6, 91.87],
    ["Delhi", 28.6, 77.2],
    ["Port Blair", 11.62, 92.72],
  ])("includes %s", (_name, lat, lon) => {
    expect(inside(lat, lon)).toBe(true);
  });

  it("does not include Lahore or Kathmandu", () => {
    expect(inside(31.55, 74.34)).toBe(false);
    expect(inside(27.7, 85.3)).toBe(false);
  });

  it("stays small enough to ship", () => {
    expect(JSON.stringify(outline).length).toBeLessThan(200_000);
  });
});
