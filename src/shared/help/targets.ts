/**
 * The controls Help can point at.
 *
 * A control marks itself with {...helpTarget("ask")} and a help topic names the
 * same word, so both sides are checked against this one list: a misspelt target
 * is a type error, and e2e/help.spec.ts proves each one is really on the page.
 */

export const HELP_TARGETS = [
  "ask",
  "assistant",
  "new-panel",
  "project",
  "device",
  "region",
  "range",
  "live",
  "dashboard",
  "views",
  "silent",
  "expand",
  "investigate",
  "panel-menu",
  "move-panel",
  "resize-panel",
  "hidden-panels",
  "theme",
] as const;
export type HelpTarget = (typeof HELP_TARGETS)[number];

export const helpTarget = (name: HelpTarget) => ({ "data-help": name });

/**
 * On a phone the scope controls are folded behind a summary. Pointing at one
 * would find nothing, so whatever folds a control marks itself `data-folded` and
 * opens when it hears this. It is drawn a frame later; both callers look again.
 * Says whether there was anything to open.
 */
export const UNFOLD_EVENT = "help-unfold";
export function unfoldFor(selector: string): boolean {
  const folded = document.querySelector(selector)?.closest("[data-folded]");
  folded?.dispatchEvent(new Event(UNFOLD_EVENT));
  return folded != null;
}

/** The first one that is actually drawn: several controls exist once per panel. */
export function findHelpTarget(name: HelpTarget): HTMLElement | null {
  const all = [...document.querySelectorAll<HTMLElement>(`[data-help="${name}"]`)];
  // Not in jsdom, where nothing has a layout to be hidden from.
  const drawn = all.find((el) => (el.checkVisibility ? el.checkVisibility() : true)) ?? null;
  if (!drawn) unfoldFor(`[data-help="${name}"]`);
  return drawn;
}
