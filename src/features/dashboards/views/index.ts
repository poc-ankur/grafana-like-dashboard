/**
 * Which component renders each Dashboards view style. One map, so adding a
 * fifth view (or swapping a placeholder for its real composition in P6–P8)
 * is a one-line change here, never a switch statement to hunt down.
 */

import type { ComponentType } from "react";
import type { DashView } from "../domain/panelSpec";
import { BoardView } from "./BoardView";
import { OrbitView } from "./OrbitView";
import { LedgerView } from "./LedgerView";
import { TopologyView } from "./TopologyView";

export const DASH_VIEW_LABELS: Record<DashView, string> = {
  orbit: "Orbit",
  ledger: "Ledger",
  topology: "Topology",
  board: "Board",
};

export const DASH_VIEW_PAGES: Record<DashView, ComponentType> = {
  orbit: OrbitView,
  ledger: LedgerView,
  topology: TopologyView,
  board: BoardView,
};

// ViewSwitcher is imported directly from "./ViewSwitcher", not re-exported
// here: it reads DASH_VIEW_LABELS from this file, and re-exporting it here
// too would make the two modules import each other.
