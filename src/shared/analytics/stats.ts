/**
 * Deterministic statistics.
 *
 * Every number that appears in a narration or an anomaly flag is computed
 * here. The model is only ever asked to phrase these — it is never given the
 * freedom to produce a figure. That is the difference between a summary that
 * can be wrong about wording and one that can be wrong about the data.
 */

import type { Freshness, Series, SnapshotRow } from "../query/types";
import type { Threshold } from "./types";

export interface SeriesStats {
  key: string;
  label: string;
  first: number;
  last: number;
  min: number;
  max: number;
  mean: number;
  stdDev: number;
  /** Change from the first to the last reading in the window. */
  delta: number;
  /** Least-squares slope, in units per hour. */
  slopePerHour: number;
  stale: boolean;
}

export interface Outlier {
  key: string;
  at: number;
  value: number;
  zScore: number;
}

export interface Breach {
  key: string;
  level: "warn" | "crit";
  threshold: number;
  firstAt: number;
  peak: number;
}

export interface PanelStats {
  series: SeriesStats[];
  outliers: Outlier[];
  breaches: Breach[];
  freshness: Freshness;
  /** Devices whose latest reading is above a threshold, from snapshot rows. */
  rowsOverThreshold: number;
  rowCount: number;
}

function summarize(series: Series): SeriesStats {
  const values = series.points.map((p) => p[1]);
  const n = values.length;
  const mean = values.reduce((a, b) => a + b, 0) / Math.max(n, 1);
  const variance = values.reduce((acc, v) => acc + (v - mean) ** 2, 0) / Math.max(n - 1, 1);

  // Least squares over (hours since start, value).
  const t0 = series.points[0]?.[0] ?? 0;
  let sx = 0;
  let sy = 0;
  let sxy = 0;
  let sxx = 0;
  for (const [t, v] of series.points) {
    const x = (t - t0) / 3_600_000;
    sx += x;
    sy += v;
    sxy += x * v;
    sxx += x * x;
  }
  const denom = n * sxx - sx * sx;
  const slopePerHour = denom === 0 ? 0 : (n * sxy - sx * sy) / denom;

  return {
    key: series.key,
    label: series.label,
    first: values[0] ?? 0,
    last: values.at(-1) ?? 0,
    min: Math.min(...values),
    max: Math.max(...values),
    mean,
    stdDev: Math.sqrt(variance),
    delta: (values.at(-1) ?? 0) - (values[0] ?? 0),
    slopePerHour,
    stale: series.stale,
  };
}

/** Points more than `z` standard deviations from the series mean. */
export function findOutliers(series: Series[], z = 2.8): Outlier[] {
  const out: Outlier[] = [];
  for (const s of series) {
    const stats = summarize(s);
    if (stats.stdDev === 0) continue;
    for (const [t, v] of s.points) {
      const score = Math.abs(v - stats.mean) / stats.stdDev;
      if (score >= z) out.push({ key: s.key, at: t, value: v, zScore: Math.round(score * 10) / 10 });
    }
  }
  // Keep the most extreme handful; a chart peppered with flags flags nothing.
  return out.sort((a, b) => b.zScore - a.zScore).slice(0, 6);
}

export function findBreaches(series: Series[], thresholds: Threshold[]): Breach[] {
  const out: Breach[] = [];
  for (const s of series) {
    for (const t of thresholds) {
      const crossing = s.points.find(([, v]) => v >= t.value);
      if (!crossing) continue;
      out.push({
        key: s.key,
        level: t.level,
        threshold: t.value,
        firstAt: crossing[0],
        peak: Math.max(...s.points.map((p) => p[1])),
      });
    }
  }
  return out;
}

export function computeStats(
  series: Series[],
  rows: SnapshotRow[],
  freshness: Freshness,
  thresholds: Threshold[],
): PanelStats {
  const lowest = thresholds.reduce<number | null>((min, t) => (min === null || t.value < min ? t.value : min), null);
  return {
    series: series.map(summarize),
    outliers: findOutliers(series),
    breaches: findBreaches(series, thresholds),
    freshness,
    rowsOverThreshold: lowest === null ? 0 : rows.filter((r) => !r.stale && r.value >= lowest).length,
    rowCount: rows.length,
  };
}
