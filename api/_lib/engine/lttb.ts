/**
 * Largest-Triangle-Three-Buckets downsampling.
 *
 * Naive decimation (take every Nth point) silently deletes thermal spikes,
 * which on this data would be a correctness bug dressed up as a performance
 * win. LTTB keeps the points that carry the shape, so a 2-sample excursion
 * above a threshold survives being drawn at 400px wide.
 */

import type { Point } from "../../../src/shared/query/types.js";

export function lttb(points: Point[], threshold: number): Point[] {
  const n = points.length;
  if (threshold >= n || threshold < 3) return points;

  const sampled: Point[] = [];
  const bucketSize = (n - 2) / (threshold - 2);

  let a = 0;
  sampled.push(points[0]!);

  for (let i = 0; i < threshold - 2; i++) {
    // Average of the next bucket, used as the third triangle vertex.
    const nextStart = Math.floor((i + 1) * bucketSize) + 1;
    const nextEnd = Math.min(Math.floor((i + 2) * bucketSize) + 1, n);
    let avgT = 0;
    let avgV = 0;
    const span = Math.max(nextEnd - nextStart, 1);
    for (let j = nextStart; j < nextEnd; j++) {
      avgT += points[j]![0];
      avgV += points[j]![1];
    }
    avgT /= span;
    avgV /= span;

    const rangeStart = Math.floor(i * bucketSize) + 1;
    const rangeEnd = Math.floor((i + 1) * bucketSize) + 1;
    const [aT, aV] = points[a]!;

    let bestArea = -1;
    let bestIndex = rangeStart;
    for (let j = rangeStart; j < Math.min(rangeEnd, n); j++) {
      const [pT, pV] = points[j]!;
      const area = Math.abs((aT - avgT) * (pV - aV) - (aT - pT) * (avgV - aV));
      if (area > bestArea) {
        bestArea = area;
        bestIndex = j;
      }
    }

    sampled.push(points[bestIndex]!);
    a = bestIndex;
  }

  sampled.push(points[n - 1]!);
  return sampled;
}
