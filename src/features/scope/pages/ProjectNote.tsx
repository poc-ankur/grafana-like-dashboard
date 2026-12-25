/**
 * What kind of tenant the project is, when that is not a real customer.
 *
 * Beside the page title and not among the filters: it says something about
 * everything on the page, and between two dropdowns it split the row it sat in.
 */

import { getFleet } from "../../../shared/catalog/fleet";
import { useScope } from "../../../shared/scope/scopeStore";

const note = "inline-flex min-h-[24px] items-center rounded-[12px] border px-2.5 py-0.5 text-[12px] leading-tight";

export function ProjectNote() {
  const project = getFleet(useScope((s) => s.fleetId));

  // Never let an invented tenant read as a real customer.
  if (project?.assumed) {
    return (
      <span
        className={`${note} border-warn/40 bg-warn/10 text-warn-ink`}
        title="No public source shows Bytebeam serving truck fleets. This project is a plausible tenant invented for the demo."
      >
        Assumed tenant · not a Bytebeam customer
      </span>
    );
  }
  if (project?.internal) return <span className={`${note} border-line-strong text-muted`}>Internal · Bytebeam platform</span>;
  return null;
}
