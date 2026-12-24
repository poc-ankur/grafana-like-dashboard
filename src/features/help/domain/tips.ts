/**
 * Later tips: which one to show, and when. Pure, so the promise behind them can
 * be tested without a page: at most one per visit, only about something the user
 * has not used, only at the moment it helps, never the same one twice, and never
 * once turned off.
 */

/** Something the user did by hand that a tip could make easier. */
export type Moment = "range-changed" | "view-changed" | "panel-hidden" | "panel-added";
/** The features the tips are about. Using one retires its tip. */
export type Feature = "type-to-move" | "command-list" | "show-here" | "arrange";

export interface Tip {
  feature: Feature;
  moment: Moment;
  /** How many times in one visit before the tip is worth saying. */
  after: number;
  text: string;
  /** Needs a keyboard, so it is not said on a touch screen. */
  keyboard?: true;
}

export const TIPS: readonly Tip[] = [
  { feature: "type-to-move", moment: "range-changed", after: 3, text: "You can also type “last 7 days” where you ask questions." },
  { feature: "command-list", moment: "view-changed", after: 4, text: "Press Ctrl and K to switch views, projects and more by typing.", keyboard: true },
  { feature: "show-here", moment: "panel-hidden", after: 1, text: "It is not deleted. Bring it back from the list below the last panel." },
  { feature: "arrange", moment: "panel-added", after: 1, text: "Drag a panel by its header to move it, or by its corner to resize it." },
];

export interface TipState {
  off: boolean;
  /** Features used, and tips already shown: neither is brought up again. */
  done: readonly Feature[];
  /** One has been shown since the page was opened. */
  shownThisVisit: boolean;
}

export function tipFor(moment: Moment, count: number, state: TipState, touch: boolean): Tip | null {
  if (state.off || state.shownThisVisit) return null;
  return TIPS.find((t) => t.moment === moment && count >= t.after && !state.done.includes(t.feature) && !(t.keyboard && touch)) ?? null;
}
