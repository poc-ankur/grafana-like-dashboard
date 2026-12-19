/**
 * Per-view grid density.
 *
 * All four views use the same 12-column system for now. Orbit, Ledger and
 * Topology don't have their own chrome built yet (see docs/ui-revamp-plan.md
 * phases P4, P6–P8) — there is nothing to tune a density against until each
 * view's composition exists. Once it does, this is the one place to change
 * that view's column count; PanelGrid itself stays config-driven, not
 * hardcoded to one column count per view.
 */

import { COLUMNS } from "./gridEngine";
import type { DashView } from "./panelSpec";

export const VIEW_COLUMNS: Record<DashView, number> = {
  orbit: COLUMNS,
  ledger: COLUMNS,
  topology: COLUMNS,
  board: COLUMNS,
};

export function columnsForView(view: DashView): number {
  return VIEW_COLUMNS[view];
}
