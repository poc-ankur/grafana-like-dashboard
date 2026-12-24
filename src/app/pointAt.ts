/** Takes the user to a control, waiting a few frames for it to be drawn. */

import { findHelpTarget, type HelpTarget } from "../shared/help/targets";
import { arriveAt } from "../shared/ui/arrive";

/** Bringing the dashboard back can take a few frames. */
const FIND_FRAMES = 30;

export function point(target: HelpTarget, onMissing: () => void, frames = FIND_FRAMES): void {
  requestAnimationFrame(() => {
    const el = findHelpTarget(target);
    // A group of controls takes no focus of its own; what does is ready to use.
    if (el) arriveAt(el, { focus: el.matches("a, button, input, select, textarea, [tabindex]") });
    else if (frames > 0) point(target, onMissing, frames - 1);
    else onMissing();
  });
}

