/**
 * Grid clustering. The grid is anchored to the world rather than the screen, so
 * panning never regroups the markers; only zooming does.
 */

export type MarkerTone = "stale" | "none" | "ok" | "warn" | "crit";

/** A cluster takes the colour of its worst member. A device that is not
 *  reporting ranks lowest: its old value must never colour anything. */
const RANK: Record<MarkerTone, number> = { stale: 0, none: 1, ok: 2, warn: 3, crit: 4 };

export interface ClusterInput {
  id: string;
  x: number;
  y: number;
  tone: MarkerTone;
}

export interface Cluster {
  key: string;
  x: number;
  y: number;
  ids: string[];
  tone: MarkerTone;
  staleCount: number;
}

export function clusterPoints(points: readonly ClusterInput[], scale: number, cellPx = 36): Cluster[] {
  const cell = cellPx / scale;
  const cells = new Map<string, Cluster>();
  for (const p of points) {
    const key = `${Math.floor(p.x / cell)}:${Math.floor(p.y / cell)}`;
    const found = cells.get(key);
    if (!found) {
      cells.set(key, { key, x: p.x, y: p.y, ids: [p.id], tone: p.tone, staleCount: p.tone === "stale" ? 1 : 0 });
      continue;
    }
    const n = found.ids.length;
    found.x = (found.x * n + p.x) / (n + 1);
    found.y = (found.y * n + p.y) / (n + 1);
    found.ids.push(p.id);
    if (p.tone === "stale") found.staleCount++;
    if (RANK[p.tone] > RANK[found.tone]) found.tone = p.tone;
  }
  return [...cells.values()];
}
