/**
 * The cue for "the app just took you somewhere".
 *
 * Several actions scroll the page for the user: a panel they asked for, a
 * button that says "Investigate", a link to the devices table. A bare scroll
 * leaves them to hunt for where they landed, so the target is also marked with
 * a short ring pulse (the `data-arrived` rule in index.css). Pulsing it while the
 * page is still scrolling would hide the cue in motion, so the mark waits for the
 * scroll to settle, and an element that was already in view is marked at once.
 *
 * Focus moves to the target too (never scrolling again), so a keyboard or
 * screen-reader user is brought to the same place and hears its name.
 */

/** How long the arrival mark stays: two pulses, then it fades. Matches index.css. */
export const ARRIVED_MS = 2000;
/** Longest wait for a scroll to finish, for browsers without the scrollend event
 *  or a scroll that never happens. */
export const SETTLE_FALLBACK_MS = 800;

const markTimers = new WeakMap<HTMLElement, number>();

function isFullyInView(el: HTMLElement): boolean {
  const r = el.getBoundingClientRect();
  return r.top >= 0 && r.bottom <= window.innerHeight && r.left >= 0 && r.right <= window.innerWidth;
}

function mark(el: HTMLElement): void {
  window.clearTimeout(markTimers.get(el));
  // Removed and re-added so a repeat (clicking the same button twice) restarts the pulse.
  el.removeAttribute("data-arrived");
  void el.offsetWidth;
  el.setAttribute("data-arrived", "");
  markTimers.set(el, window.setTimeout(() => el.removeAttribute("data-arrived"), ARRIVED_MS));
}

export interface ArriveOptions {
  /** Where in the window the target lands. Centre keeps it clear of the sticky bar. */
  block?: ScrollLogicalPosition;
  /** Also move focus to it (without scrolling). Default true. */
  focus?: boolean;
}

export function arriveAt(el: HTMLElement | null | undefined, { block = "center", focus = true }: ArriveOptions = {}): void {
  if (!el) return;

  const reduce = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches === true;
  const alreadyThere = isFullyInView(el);
  el.scrollIntoView?.({ behavior: reduce ? "auto" : "smooth", block });

  if (focus) {
    // A section or panel is not focusable by default; -1 lets it take focus
    // without joining the tab order.
    if (!el.hasAttribute("tabindex")) el.tabIndex = -1;
    el.focus({ preventScroll: true });
  }

  if (alreadyThere) {
    mark(el);
    return;
  }

  // Whichever comes first: the browser says the scroll ended, or a fallback timer.
  let settled = false;
  const settle = () => {
    if (settled) return;
    settled = true;
    document.removeEventListener("scrollend", settle, true);
    window.clearTimeout(fallback);
    mark(el);
  };
  const fallback = window.setTimeout(settle, SETTLE_FALLBACK_MS);
  document.addEventListener("scrollend", settle, true);
}
