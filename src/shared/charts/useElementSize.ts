/**
 * Measures an element's box so a chart can draw to the shape it is actually
 * given. Some SVG charts used `preserveAspectRatio="none"`, which stretches the
 * drawing to fit — harmless for bars and cells, but it turns circles into
 * ellipses once a panel is expanded to a very different shape. Those charts
 * size their viewBox from this instead, so a dot stays a dot.
 */

import { useEffect, useState } from "react";

/**
 * A callback ref, not an object ref: a chart that first renders nothing (no
 * data yet) and later renders its element would otherwise never get observed,
 * because an effect with a fixed dependency list runs once, before the element
 * exists. The element lives in state, so the observer attaches whenever it does.
 */
export function useElementSize<T extends HTMLElement>(): { ref: (node: T | null) => void; width: number; height: number } {
  const [el, setEl] = useState<T | null>(null);
  const [size, setSize] = useState({ width: 0, height: 0 });

  useEffect(() => {
    if (!el || typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(([entry]) => {
      if (!entry) return;
      const { width, height } = entry.contentRect;
      setSize((prev) => (prev.width === width && prev.height === height ? prev : { width, height }));
    });
    observer.observe(el);
    return () => observer.disconnect();
  }, [el]);

  return { ref: setEl, ...size };
}

/** The drawing height, in a chart's 100-unit-wide coordinate space, that
 *  matches a measured box — or `fallback` until the box has been measured. */
export function unitsHigh(width: number, height: number, fallback = 64): number {
  if (width <= 0 || height <= 0) return fallback;
  return Math.min(Math.max((100 * height) / width, 20), 160);
}

/**
 * A strip's thickness in an expanded panel. A strip chart (a state timeline, an
 * uptime row) is honestly thin in a small tile, but in a large panel it floats
 * in empty space; this grows it with the height it is given, within limits, and
 * returns `undefined` — "use the compact default" — until the box is wide enough
 * to be worth it.
 */
export function stripThickness(width: number, height: number, min: number, max: number, share = 0.4): number | undefined {
  if (width < 480 || height <= 0) return undefined;
  return Math.round(Math.min(Math.max(height * share, min), max));
}
