/**
 * Orbit — variant A's style: a computed headline and root-cause card, a KPI
 * strip, and a reporting-health radial hero (docs/ui-revamp-plan.md P6),
 * above the same editable panel grid every other view reads, in Orbit's own
 * layout (ADR 0002).
 */

import { PanelGrid } from "../pages/PanelGrid";
import { OrbitChrome } from "./OrbitChrome";

export function OrbitView() {
  return (
    <>
      <OrbitChrome />
      <PanelGrid view="orbit" />
    </>
  );
}
