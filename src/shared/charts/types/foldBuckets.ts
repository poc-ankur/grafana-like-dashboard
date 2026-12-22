/**
 * Folding a long series into a few buckets for the range-bars chart. Plain
 * logic, kept out of the component file so that file only exports a component
 * (which hot reload needs) and this can be tested without rendering anything.
 */

export const MAX_BUCKETS = 40;

export interface Bucket {
  t: number;
  avg: number;
  min?: number;
  max?: number;
}

export function foldBuckets(
  avg: Array<[number, number]>,
  min: Array<[number, number]> | undefined,
  max: Array<[number, number]> | undefined,
  limit = MAX_BUCKETS,
): Bucket[] {
  const hasBand = min !== undefined && max !== undefined && min.length === avg.length && max.length === avg.length;
  const size = Math.max(Math.ceil(avg.length / limit), 1);
  const out: Bucket[] = [];
  for (let i = 0; i < avg.length; i += size) {
    const idx = Array.from({ length: Math.min(size, avg.length - i) }, (_, k) => i + k);
    const mean = idx.reduce((s, j) => s + avg[j]![1], 0) / idx.length;
    out.push({
      t: avg[i]![0],
      avg: mean,
      min: hasBand ? Math.min(...idx.map((j) => min![j]![1])) : undefined,
      max: hasBand ? Math.max(...idx.map((j) => max![j]![1])) : undefined,
    });
  }
  return out;
}
