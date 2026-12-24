/**
 * The display name of each Dashboards view. Its own module, not part of
 * views/index.ts: that file imports every view component (the whole dashboard),
 * and the app shell and command palette, which load before sign-in finishes,
 * only need these four words. Keeping them apart is what lets the dashboard load
 * as its own chunk instead of riding along in the first download.
 */

import type { DashView } from "../domain/panelSpec";

export const DASH_VIEW_LABELS: Record<DashView, string> = {
  orbit: "Orbit",
  ledger: "Ledger",
  topology: "Topology",
  board: "Board",
};

/** What each view is best for, in one line: the names alone do not say. */
export const DASH_VIEW_HINTS: Record<DashView, string> = {
  orbit: "Is the fleet healthy?",
  ledger: "What is near a limit?",
  topology: "Which group is it?",
  board: "Just the panels",
};
