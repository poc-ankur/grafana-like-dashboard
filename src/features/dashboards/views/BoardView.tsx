/**
 * Board — variant D's style: the free-form editable grid, full chart
 * gallery. This is today's whole Dashboards experience, unchanged; it is the
 * default view (docs/ui-revamp-plan.md §1) so nobody's workflow changes on
 * first load after the other three views ship.
 */

import { PanelGrid } from "../pages/PanelGrid";

export function BoardView() {
  return <PanelGrid view="board" />;
}
