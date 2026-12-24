/** Where the guide card sits: a corner that leaves the target in view. Pure. */

export interface Box {
  top: number;
  left: number;
  width: number;
  height: number;
}

const WIDTH = 320;
/** Roughly how tall the card is, for keeping clear of the target. */
const HEIGHT = 220;
const GAP = 16;

export type Corner = "bottom-left" | "bottom-right" | "top-right" | "top-left";

/** The first corner whose card would not cover the target. */
export function cornerFor(target: Box | null, view: { width: number; height: number }): Corner {
  const corners: Corner[] = ["bottom-left", "bottom-right", "top-right", "top-left"];
  if (!target) return "bottom-left";
  const free = corners.find((corner) => {
    const left = corner.endsWith("left") ? GAP + 64 : view.width - GAP - WIDTH;
    const top = corner.startsWith("top") ? GAP : view.height - GAP - HEIGHT;
    const clear = target.left > left + WIDTH || target.left + target.width < left || target.top > top + HEIGHT || target.top + target.height < top;
    return clear;
  });
  return free ?? "bottom-left";
}

