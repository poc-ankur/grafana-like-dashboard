/**
 * Turns one step of a track into what the map draws. Pure, so the honesty
 * rules (a silent device has no colour) are tested without a DOM.
 */

import type { MarkerTone } from "../../geo/cluster";
import { toWorld } from "../../geo/project";
import type { Threshold } from "../../analytics/types";
import type { TrackData } from "../../query/types";
import { thresholdLevel } from "./helpers";

export interface Marker {
  id: string;
  lat: number;
  lon: number;
  /** World coordinates (geo/project.ts). */
  x: number;
  y: number;
  tone: MarkerTone;
  value: number | null;
  size: number | null;
  sendsValue: boolean;
  lastAt: number;
  /** 0..1 along the scale, for a reading that has no limits. */
  shade: number | null;
  radius: number;
}

export interface Extent {
  min: number;
  max: number;
}

/** Smallest and largest of the numbers present. */
export function extent(values: Float32Array | null): Extent | null {
  let min = Infinity;
  let max = -Infinity;
  for (const v of values ?? []) {
    if (Number.isNaN(v)) continue;
    if (v < min) min = v;
    if (v > max) max = v;
  }
  return min <= max ? { min, max } : null;
}

const share = (v: number, e: Extent) => (e.max > e.min ? (v - e.min) / (e.max - e.min) : 0.5);

export function markersAt(
  track: TrackData,
  step: number,
  options: { colorBy: "health" | "value"; thresholds: Threshold[]; scale: Extent | null; sizes: Extent | null },
): Marker[] {
  const steps = track.times.length;
  return track.devices.map((device, d) => {
    const i = d * steps + step;
    const lat = track.lat[i]!;
    const lon = track.lon[i]!;
    const reporting = track.reporting[i] === 1;
    const raw = track.value[i]!;
    const value = reporting && !Number.isNaN(raw) ? raw : null;
    const rawSize = track.size?.[i];
    const size = reporting && rawSize !== undefined && !Number.isNaN(rawSize) ? rawSize : null;

    let tone: MarkerTone;
    let shade: number | null = null;
    if (!reporting) tone = "stale";
    else if (options.colorBy === "health") tone = device.health === "degraded" ? "warn" : "ok";
    else if (value === null) tone = "none";
    else if (options.thresholds.length > 0) tone = thresholdLevel(value, options.thresholds);
    else {
      tone = "ok";
      shade = options.scale ? share(value, options.scale) : 0.5;
    }

    return {
      id: device.id,
      lat,
      lon,
      ...toWorld({ lat, lon }),
      tone,
      value,
      size,
      sendsValue: device.sendsValue,
      lastAt: reporting ? track.times[step]! : device.lastAt,
      shade,
      radius: size !== null && options.sizes ? 3.5 + share(size, options.sizes) * 6 : 5,
    };
  });
}

/** The fill for a marker or cluster. Not reporting is hollow, never filled. */
export function toneFill(tone: MarkerTone, shaded: boolean): string {
  if (tone === "stale") return "var(--color-surface)";
  if (tone === "none") return "var(--color-muted)";
  if (shaded) return "var(--color-series-1)";
  return tone === "crit" ? "var(--color-crit)" : tone === "warn" ? "var(--color-warn)" : "var(--color-ok)";
}

/** A trail as runs of consecutive reporting steps: a gap breaks the line. */
export function trailRuns(track: TrackData, until: number): number[][] {
  const runs: number[][] = [];
  let run: number[] = [];
  track.times.forEach((t, s) => {
    if (t <= until && track.reporting[s] === 1) run.push(s);
    else if (run.length > 0) {
      runs.push(run);
      run = [];
    }
  });
  if (run.length > 0) runs.push(run);
  return runs;
}
