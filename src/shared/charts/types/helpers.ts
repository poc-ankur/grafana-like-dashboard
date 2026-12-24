/**
 * Small helpers shared by several chart bodies — threshold level, its colour,
 * and reading a series' latest point. Kept here rather than duplicated per
 * file, since stat, gauge, bar and table all need the exact same threshold
 * logic and must never silently drift apart on what counts as "warn".
 */

import type { Series, SnapshotRow } from "../../query/types";
import type { Threshold } from "../../analytics/types";

export function thresholdLevel(value: number, thresholds: Threshold[]): "ok" | "warn" | "crit" {
  let level: "ok" | "warn" | "crit" = "ok";
  for (const t of thresholds) {
    if (value >= t.value) level = t.level === "crit" ? "crit" : level === "crit" ? "crit" : "warn";
  }
  return level;
}

export const LEVEL_COLOR: Record<"ok" | "warn" | "crit", string> = {
  ok: "var(--color-ink)",
  warn: "var(--color-warn-ink)",
  crit: "var(--color-crit-ink)",
};

/** Level -> solid colour for marks (bars, dots, rings), where green is a real
 *  "all clear". Text uses LEVEL_COLOR, which keeps an ok number neutral ink. */
export const LEVEL_FILL: Record<"ok" | "warn" | "crit", string> = {
  ok: "var(--color-ok)",
  warn: "var(--color-warn)",
  crit: "var(--color-crit)",
};

/** Level -> text colour where "ok" should read as good news, not just neutral. */
export const LEVEL_STATUS_INK: Record<"ok" | "warn" | "crit", string> = {
  ok: "var(--color-ok-ink)",
  warn: "var(--color-warn-ink)",
  crit: "var(--color-crit-ink)",
};

/** A device's catalog health class, not a threshold level — live/degraded
 *  map to ok/warn-ish tones, stale and dead each read as unmistakably not
 *  live. Shared by every chart that colours points or slices by health. */
export const HEALTH_COLOR: Record<string, string> = {
  live: "var(--color-ok)",
  degraded: "var(--color-warn)",
  stale: "var(--color-stale)",
  dead: "var(--color-crit)",
};

export function lastValue(series: Series[]): { value: number; stale: boolean } | null {
  const first = series[0];
  const point = first?.points.at(-1);
  if (!first || !point) return null;
  return { value: point[1], stale: first.stale };
}

/** Which row field a group-by resolves to. "region"/"model"/"firmware"/"cohort" are
 *  real per-row fields; anything else (ungrouped, "fleet", "device") falls
 *  back to health — always present, always a meaningful share to show. */
export function rowGroupKey(row: SnapshotRow, groupBy?: string | null): string {
  switch (groupBy) {
    case "region":
      return row.region;
    case "model":
      return row.model;
    case "firmware":
      return row.firmware;
    case "cohort":
      return row.cohort;
    default:
      return row.health;
  }
}

export interface GroupedRows {
  key: string;
  rows: SnapshotRow[];
}

/** Rows grouped by rowGroupKey, in first-seen order. Stale rows are excluded
 *  unless the grouping *is* health — excluding them there would hide exactly
 *  the thing a health breakdown exists to show. */
export function groupRows(rows: SnapshotRow[], groupBy?: string | null): GroupedRows[] {
  const byHealth = groupBy !== "region" && groupBy !== "model" && groupBy !== "firmware";
  const pool = byHealth ? rows : rows.filter((r) => !r.stale);
  const order: string[] = [];
  const groups = new Map<string, SnapshotRow[]>();
  for (const row of pool) {
    const key = rowGroupKey(row, groupBy);
    const existing = groups.get(key);
    if (existing) existing.push(row);
    else {
      order.push(key);
      groups.set(key, [row]);
    }
  }
  return order.map((key) => ({ key, rows: groups.get(key)! }));
}

/** Linear-interpolated percentile over already-sorted values (0..1). */
export function percentile(sorted: number[], p: number): number {
  if (sorted.length === 0) return 0;
  if (sorted.length === 1) return sorted[0]!;
  const rank = p * (sorted.length - 1);
  const lo = Math.floor(rank);
  const hi = Math.ceil(rank);
  if (lo === hi) return sorted[lo]!;
  const frac = rank - lo;
  return sorted[lo]! * (1 - frac) + sorted[hi]! * frac;
}

export interface TreemapItem {
  key: string;
  value: number;
}

export interface TreemapRect extends TreemapItem {
  x: number;
  y: number;
  w: number;
  h: number;
}

/**
 * Slice-and-dice treemap: split the largest-value-first items into two
 * groups as close to equal total value as possible, cut the rectangle
 * perpendicular to the last cut, and recurse. Not squarified (real
 * squarified treemaps balance aspect ratio too), but area stays exactly
 * proportional to value, which is the one property a treemap must not get
 * wrong — a bigger rectangle must mean a bigger number, full stop.
 */
export function layoutTreemap(items: TreemapItem[], x: number, y: number, w: number, h: number, horizontal = true): TreemapRect[] {
  if (items.length === 0) return [];
  if (items.length === 1) return [{ ...items[0]!, x, y, w, h }];

  const total = items.reduce((sum, i) => sum + i.value, 0);
  if (total <= 0) return [];

  let acc = 0;
  let splitAt = 1;
  for (let i = 0; i < items.length; i++) {
    acc += items[i]!.value;
    if (acc >= total / 2) {
      splitAt = i + 1;
      break;
    }
  }
  const left = items.slice(0, splitAt);
  const right = items.slice(splitAt);
  const leftFraction = left.reduce((sum, i) => sum + i.value, 0) / total;

  if (horizontal) {
    const w1 = w * leftFraction;
    return [...layoutTreemap(left, x, y, w1, h, !horizontal), ...layoutTreemap(right, x + w1, y, w - w1, h, !horizontal)];
  }
  const h1 = h * leftFraction;
  return [...layoutTreemap(left, x, y, w, h1, !horizontal), ...layoutTreemap(right, x, y + h1, w, h - h1, !horizontal)];
}

/** A scale value as text. Zero reads "0 kWh", not "0.0 kWh": on an axis the
 *  decimals of a baseline only add noise. */
export function scaleText(value: number, unit: string | undefined, decimals: number): string {
  if (value === 0) return unit ? `0 ${unit}` : "0";
  const n = Math.abs(value) >= 1000 ? Math.round(value).toLocaleString() : value.toFixed(decimals);
  return unit ? `${n} ${unit}` : n;
}
