/**
 * The map's projection and viewport arithmetic. Web Mercator, because it is
 * what every map a user has seen looks like, and a small pure module because
 * India-only needs no tiles, no datum handling and no library (ADR 0005).
 *
 * "World" units run 0..1 across the whole globe; a View says which world point
 * sits at the centre of the box and how many pixels one world unit covers.
 */

export interface Size {
  width: number;
  height: number;
}

export interface View {
  cx: number;
  cy: number;
  /** Pixels per world unit. */
  scale: number;
}

export interface LatLon {
  lat: number;
  lon: number;
}

/** The map never leaves this box: the product is India only, for now. */
export const INDIA_BOUNDS = { minLat: 6, maxLat: 37.5, minLon: 67.5, maxLon: 98 } as const;

/** About 20 m to a pixel: enough to separate vehicles in one city. */
const MAX_SCALE = 2_000_000;

export function toWorld({ lat, lon }: LatLon): { x: number; y: number } {
  const phi = (lat * Math.PI) / 180;
  return { x: (lon + 180) / 360, y: (1 - Math.log(Math.tan(Math.PI / 4 + phi / 2)) / Math.PI) / 2 };
}

export function toScreen(world: { x: number; y: number }, view: View, size: Size): { x: number; y: number } {
  return { x: (world.x - view.cx) * view.scale + size.width / 2, y: (world.y - view.cy) * view.scale + size.height / 2 };
}

const BOX = (() => {
  const nw = toWorld({ lat: INDIA_BOUNDS.maxLat, lon: INDIA_BOUNDS.minLon });
  const se = toWorld({ lat: INDIA_BOUNDS.minLat, lon: INDIA_BOUNDS.maxLon });
  return { x0: nw.x, y0: nw.y, x1: se.x, y1: se.y };
})();

/** The scale at which all of India just fits: nobody can zoom out past it. */
function minScale(size: Size): number {
  return Math.min(size.width / (BOX.x1 - BOX.x0), size.height / (BOX.y1 - BOX.y0));
}

/** Keep the viewport inside India. A box wider than India is centred on it. */
export function clampView(view: View, size: Size): View {
  const scale = Math.min(Math.max(view.scale, minScale(size)), MAX_SCALE);
  const axis = (centre: number, extent: number, lo: number, hi: number) => {
    const half = extent / 2 / scale;
    return half * 2 >= hi - lo ? (lo + hi) / 2 : Math.min(Math.max(centre, lo + half), hi - half);
  };
  return { scale, cx: axis(view.cx, size.width, BOX.x0, BOX.x1), cy: axis(view.cy, size.height, BOX.y0, BOX.y1) };
}

/** A view showing every point with a margin; all of India when there are none.
 *  `maxFit` stops a single device from being zoomed to the limit. */
export function fitView(points: readonly LatLon[], size: Size, padding = 24, maxFit = 800_000): View {
  if (points.length === 0) return clampView({ cx: (BOX.x0 + BOX.x1) / 2, cy: (BOX.y0 + BOX.y1) / 2, scale: 0 }, size);
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const p of points) {
    const w = toWorld(p);
    x0 = Math.min(x0, w.x);
    y0 = Math.min(y0, w.y);
    x1 = Math.max(x1, w.x);
    y1 = Math.max(y1, w.y);
  }
  const scale = Math.min(
    Math.max(size.width - padding * 2, 1) / Math.max(x1 - x0, 1e-9),
    Math.max(size.height - padding * 2, 1) / Math.max(y1 - y0, 1e-9),
    maxFit,
  );
  return clampView({ cx: (x0 + x1) / 2, cy: (y0 + y1) / 2, scale }, size);
}

/** Zoom by `factor`, keeping the world point under (px, py) where it is. */
export function zoomAt(view: View, size: Size, factor: number, px = size.width / 2, py = size.height / 2): View {
  const scale = Math.min(Math.max(view.scale * factor, minScale(size)), MAX_SCALE);
  const dx = px - size.width / 2;
  const dy = py - size.height / 2;
  return clampView({ scale, cx: view.cx + dx / view.scale - dx / scale, cy: view.cy + dy / view.scale - dy / scale }, size);
}

/** Drag the map by screen pixels. */
export function panBy(view: View, size: Size, dx: number, dy: number): View {
  return clampView({ scale: view.scale, cx: view.cx - dx / view.scale, cy: view.cy - dy / view.scale }, size);
}
