/**
 * Shrinks the India boundary files into src/shared/geo/indiaOutline.json.
 *
 * The sources are tens of megabytes of survey-grade points; the map is a few
 * hundred pixels wide, so anything finer than about 2 km is invisible. Run only
 * when the boundary changes. The inputs are not committed: see ADR 0005.
 *
 *   node scripts/build-india-outline.mjs <india-soi.geojson> <Admin2.shp>
 */
import { readFileSync, writeFileSync } from "node:fs";

const [nationalPath, statesPath] = process.argv.slice(2);
if (!nationalPath || !statesPath) throw new Error("usage: build-india-outline.mjs <india-soi.geojson> <Admin2.shp>");

/** Douglas-Peucker, iterative so a 100k-point ring cannot overflow the stack. */
function simplify(points, tolerance) {
  const keep = new Uint8Array(points.length);
  keep[0] = keep[points.length - 1] = 1;
  const stack = [[0, points.length - 1]];
  while (stack.length > 0) {
    const [a, b] = stack.pop();
    const [ax, ay] = points[a];
    const dx = points[b][0] - ax;
    const dy = points[b][1] - ay;
    const len = dx * dx + dy * dy;
    let worst = 0;
    let at = -1;
    for (let i = a + 1; i < b; i++) {
      const t = len === 0 ? 0 : Math.min(Math.max(((points[i][0] - ax) * dx + (points[i][1] - ay) * dy) / len, 0), 1);
      const d = Math.hypot(points[i][0] - ax - t * dx, points[i][1] - ay - t * dy);
      if (d > worst) [worst, at] = [d, i];
    }
    if (worst > tolerance) {
      keep[at] = 1;
      stack.push([a, at], [at, b]);
    }
  }
  return points.filter((_, i) => keep[i]);
}

/** Flat [lon, lat, lon, lat, ...] per ring, to two decimals (about 1 km). */
function shrink(rings, tolerance, minArea) {
  const out = [];
  for (const ring of rings) {
    let area = 0;
    for (let i = 1; i < ring.length; i++) area += ring[i - 1][0] * ring[i][1] - ring[i][0] * ring[i - 1][1];
    if (Math.abs(area / 2) < minArea) continue;
    const s = simplify(ring, tolerance);
    if (s.length >= 4) out.push(s.flatMap(([x, y]) => [Math.round(x * 100) / 100, Math.round(y * 100) / 100]));
  }
  return out;
}

const national = JSON.parse(readFileSync(nationalPath, "utf8")).features.flatMap((f) =>
  f.geometry.type === "Polygon" ? f.geometry.coordinates : f.geometry.coordinates.flat(),
);

/** Polygon records (shape type 5) of an ESRI shapefile. */
function shapefileRings(buffer) {
  const rings = [];
  for (let off = 100; off < buffer.length; off += 8 + buffer.readInt32BE(off + 4) * 2) {
    const at = off + 8;
    if (buffer.readInt32LE(at) !== 5) continue;
    const parts = buffer.readInt32LE(at + 36);
    const total = buffer.readInt32LE(at + 40);
    const first = at + 44 + parts * 4;
    for (let p = 0; p < parts; p++) {
      const from = buffer.readInt32LE(at + 44 + p * 4);
      const to = p + 1 < parts ? buffer.readInt32LE(at + 48 + p * 4) : total;
      const ring = [];
      for (let i = from; i < to; i++) ring.push([buffer.readDoubleLE(first + i * 16), buffer.readDoubleLE(first + i * 16 + 8)]);
      rings.push(ring);
    }
  }
  return rings;
}

const out = {
  attribution: "Boundaries: DataMeet, CC BY 4.0",
  national: shrink(national, 0.02, 0.003),
  states: shrink(shapefileRings(readFileSync(statesPath)), 0.03, 0.02),
};
writeFileSync(new URL("../src/shared/geo/indiaOutline.json", import.meta.url), JSON.stringify(out));
console.log(`national ${out.national.length} rings, states ${out.states.length} rings, ${(JSON.stringify(out).length / 1024).toFixed(0)} KB`);
