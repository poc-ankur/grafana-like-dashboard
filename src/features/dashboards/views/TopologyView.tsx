/**
 * Topology — variant C's style: a fleet → region → model → firmware graph
 * as the centrepiece, with a details rail (docs/ui-revamp-plan.md P8), above
 * the same editable panel grid every other view reads, in Topology's own
 * layout (ADR 0002). The ask bar stays in the page header rather than being
 * duplicated inline beside the graph — a layout nicety the mock has and this
 * view doesn't, left for a later pass since the bar already works from here.
 */

import { PanelGrid } from "../pages/PanelGrid";
import { TopologyChrome } from "./TopologyChrome";

export function TopologyView() {
  return (
    <>
      <TopologyChrome />
      <PanelGrid view="topology" />
    </>
  );
}
