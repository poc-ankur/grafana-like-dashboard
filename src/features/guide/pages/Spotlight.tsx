/**
 * A ring round the control being talked about, which travels to the next one.
 * It never takes a click: the page underneath stays as usable as ever.
 */

import type { Gesture } from "../domain/lessons";
import type { Box } from "../domain/placement";

const PAD = 4;

export function Spotlight({ box, gesture }: { box: Box; gesture?: Gesture }) {
  return (
    <div
      aria-hidden="true"
      data-guide="spotlight"
      className="pointer-events-none fixed z-50 rounded-[10px] outline-[3px] outline-offset-0 outline-accent transition-[top,left,width,height] duration-500 ease-out [outline-style:solid] motion-reduce:transition-none"
      style={{ top: box.top - PAD, left: box.left - PAD, width: box.width + PAD * 2, height: box.height + PAD * 2 }}
    >
      {gesture && <span className={`guide-pointer guide-pointer-${gesture} absolute right-1 -bottom-3 size-[18px] rounded-full border-2 border-accent-ink bg-accent`} />}
    </div>
  );
}
