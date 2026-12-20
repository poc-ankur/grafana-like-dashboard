/**
 * The sign-in page's product tour: which screens it shows and in what order,
 * and the one piece of logic a carousel needs (wrapping step). Pure, so the
 * order and copy are unit-tested without a DOM.
 *
 * Each slide is a real screen of the app — the four Dashboards views, captured
 * over the deterministic demo data by scripts/capture-showcase.mjs — so the
 * marketing never shows anything the product does not actually draw.
 */

export type ShowcaseView = "orbit" | "ledger" | "topology" | "board";

export interface ShowcaseSlide {
  view: ShowcaseView;
  /** The view's name, as the sidebar calls it. */
  name: string;
  title: string;
  body: string;
  /** What the screenshot shows, for screen readers. */
  alt: string;
}

export const SHOWCASE_SLIDES: readonly ShowcaseSlide[] = [
  {
    view: "orbit",
    name: "Orbit",
    title: "Fleet health at a glance",
    body: "A reporting-health dial, the worst threshold breach named in a sentence, and its likely root cause.",
    alt: "The Orbit view: a headline naming the worst panel, a dial of devices reporting, and a root-cause card.",
  },
  {
    view: "board",
    name: "Board",
    title: "Ask for a panel in a sentence",
    body: "Type what you want to see; the form is only the fallback. Twenty chart types on one free-form board.",
    alt: "The Board view: a row of stat tiles and a grid of charts, each noting how many devices are not reporting.",
  },
  {
    view: "topology",
    name: "Topology",
    title: "Find where it is failing",
    body: "Fleet to region to model to firmware, every node coloured by health, with the details one click away.",
    alt: "The Topology view: a tree of the fleet by region, model and firmware, with a health breakdown beside it.",
  },
  {
    view: "ledger",
    name: "Ledger",
    title: "Never drawn as live when it is not",
    body: "Devices that stop reporting are labelled and left out of every aggregate, so the headline stays true.",
    alt: "The Ledger view: a headline of fleet reporting, a breach-annotated chart and a fleet health score.",
  },
];

/** Moves `delta` slides from `index`, wrapping at both ends. */
export function stepSlide(index: number, delta: number, count: number): number {
  if (count <= 0) return 0;
  return (((index + delta) % count) + count) % count;
}

/** How long each slide stays before the tour advances on its own. */
export const SHOWCASE_INTERVAL_MS = 6000;
