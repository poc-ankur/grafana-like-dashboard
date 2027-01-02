/**
 * Where a radar's axis labels go and how large they are, in the chart's own
 * 100-unit square, which is fitted to the shorter side of its box.
 */

/** The drawing's own label size, until the box has been measured and in any
 *  panel large enough for it to be readable. */
const MIN_UNITS = 3.4;
/** Past this a label takes more of a small chart than the shape does. */
const MAX_UNITS = 7;
const TARGET_PX = 12;
/** Average glyph width as a share of the font size, rounded up. */
const GLYPH = 0.58;

export function labelSize(width: number, height: number): number {
  const side = Math.min(width, height);
  if (side <= 0) return MIN_UNITS;
  return Math.min(Math.max((TARGET_PX * 100) / side, MIN_UNITS), MAX_UNITS);
}

/** A label beside the shape reads outward, clear of it, when the box is wide
 *  enough to hold it there; otherwise it is centred on its spoke. */
export function labelAnchor(x: number, label: string, width: number, height: number): "start" | "middle" | "end" {
  const side = Math.min(width, height);
  const out = Math.abs(x - 50);
  if (side <= 0 || out < 5) return "middle";
  const room = (50 * width) / side - out;
  if (label.length * labelSize(width, height) * GLYPH > room) return "middle";
  return x > 50 ? "start" : "end";
}
