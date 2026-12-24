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

/** The first one that is actually drawn: several controls exist once per panel. */
export function findHelpTarget(name: HelpTarget): HTMLElement | null {
  const all = [...document.querySelectorAll<HTMLElement>(`[data-help="${name}"]`)];
  // Not in jsdom, where nothing has a layout to be hidden from.
  return all.find((el) => (el.checkVisibility ? el.checkVisibility() : true)) ?? null;
}
