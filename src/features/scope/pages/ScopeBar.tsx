/**
 * Scope bar.
 *
 * One row that every panel obeys: project, device, region, time range. Grafana
 * splits this across a time picker, a template-variable config screen and
 * per-panel overrides; here the controls are visible chips and there is nowhere
 * else to look.
 *
 * It is also the page's one toolbar: sticky, one row where the width allows,
 * with the page's own actions handed in on the right so nothing sits above it.
 *
 * Picking a device is also what switches the dashboard from fleet scope to
 * device scope — the same panels, re-interpreted.
 */

import type { ReactNode } from "react";
import { devicesIn, FLEETS, getDevice, getFleet } from "../../../shared/catalog/fleet";
import { RANGES } from "../../../shared/time";
import { Select } from "../../../shared/ui/Select";
import { Icon } from "../../../shared/ui/Icon";
import { useScope } from "../data/scopeStore";
import { useUi } from "../../../app/uiStore";

// border-line-strong, not border-line: the border is the only boundary these
// controls have (same fill as the surface around them), so it needs the 3:1
// non-text contrast floor, not the panel-edge's decorative one.
const control =
  "min-h-[var(--control-height)] rounded-[var(--radius-control)] border border-line-strong bg-surface px-3 text-[13px] text-ink hover:bg-sunken";

const FAULT_LABEL = { slow: "slow", empty: "empty", error: "error" } as const;

export function ScopeBar({ actions }: { actions?: ReactNode }) {
  const { scope, fleetId, deviceId, region, range, live } = useScope();
  const { setFleet, setDevice, setRegion, setRange, toggleLive } = useScope();
  const forcedFault = useUi((s) => s.forcedFault);
  const setForcedFault = useUi((s) => s.setForcedFault);

  // A short, readable slice — the full picker with search arrives in Phase 2.
  const devices = devicesIn(fleetId).slice(0, 40);
  const regions = [...new Set(devicesIn(fleetId).map((d) => d.region))];
  const project = getFleet(fleetId);

  // The currently-scoped device can come from outside that slice — picked
  // from a table row, say. The <select> must still show it, or the control
  // silently lies: it would fall back to "All devices (fleet scope)" while
  // every panel on the page is actually reading one device.
  const selectedDevice = deviceId ? getDevice(deviceId) : undefined;
  const deviceOptions = selectedDevice && !devices.some((d) => d.id === selectedDevice.id) ? [selectedDevice, ...devices] : devices;

  return (
    // Sticky so scope is always one glance away while a long board scrolls.
    // The "force a panel state" demo control is not here any more: it lives in
    // the command palette, and shows below only while it is actually in force.
    <div className="sticky top-0 z-20 flex flex-wrap items-center gap-2 border-b border-line bg-canvas/95 px-5 py-2.5 backdrop-blur">
      {/* Bytebeam's word for a tenant's device group is "project"; the id
          stays fleetId in the store and URL so links keep working. */}
      <label className="sr-only" htmlFor="fleet">
        Project
      </label>
      <Select id="fleet" value={fleetId} onChange={(e) => setFleet(e.target.value)}>
        {FLEETS.map((f) => (
          <option key={f.id} value={f.id}>
            {f.name} · {f.size} devices
          </option>
        ))}
      </Select>
      {project?.assumed && (
        // Never let an invented tenant read as a real customer.
        <span
          className="inline-flex min-h-[28px] items-center rounded-full border border-warn/40 bg-warn/10 px-2.5 text-[12px] text-warn-ink"
          title="No public source shows Bytebeam serving truck fleets. This project is a plausible tenant invented for the demo."
        >
          Assumed tenant · not a Bytebeam customer
        </span>
      )}
      {project?.internal && (
        <span className="inline-flex min-h-[28px] items-center rounded-full border border-line-strong px-2.5 text-[12px] text-muted">
          Internal · Bytebeam platform
        </span>
      )}

      <label className="sr-only" htmlFor="device">
        Device
      </label>
      <Select id="device" value={deviceId ?? ""} onChange={(e) => setDevice(e.target.value || null)}>
        <option value="">All devices (fleet scope)</option>
        {deviceOptions.map((d) => (
          <option key={d.id} value={d.id}>
            {d.id}
            {d.health !== "live" ? ` · ${d.health}` : ""}
          </option>
        ))}
      </Select>

      <label className="sr-only" htmlFor="region">
        Region
      </label>
      <Select id="region" value={region ?? ""} onChange={(e) => setRegion(e.target.value || null)}>
        <option value="">All regions</option>
        {regions.map((r) => (
          <option key={r} value={r}>
            {r}
          </option>
        ))}
      </Select>

      <div
        className="flex items-center gap-0.5 rounded-[var(--radius-control)] border border-line-strong bg-surface p-[3px]"
        role="group"
        aria-label="Time range"
      >
        {RANGES.map((r) => (
          <button
            key={r.key}
            type="button"
            aria-pressed={range === r.key}
            onClick={() => setRange(r.key)}
            className={
              range === r.key
                ? "min-h-[30px] rounded-[6px] bg-accent px-3 text-[12px] font-medium text-accent-ink"
                : "min-h-[30px] rounded-[6px] px-3 text-[12px] text-muted hover:text-ink"
            }
          >
            {r.label.replace("Last ", "")}
          </button>
        ))}
      </div>

      <span className="flex-1" />

      {forcedFault && (
        <button
          type="button"
          onClick={() => setForcedFault(null)}
          className="inline-flex min-h-[30px] items-center gap-1.5 rounded-full bg-warn/15 px-3 text-[12px] text-warn-ink"
          title="Demo control: every panel is being forced into one state. Click to clear."
        >
          Forced: {FAULT_LABEL[forcedFault]}
          <Icon name="close" className="text-[10px]" />
          <span className="sr-only">Clear the forced panel state</span>
        </button>
      )}

      <span
        className="hidden rounded-full bg-accent-weak px-2.5 py-1 text-[12px] text-ink xl:inline"
        title="Fleet scope aggregates; device scope shows raw series"
      >
        {scope} scope
      </span>

      <button type="button" onClick={toggleLive} aria-pressed={live} className={`${control} inline-flex items-center gap-2`}>
        <Icon name="dot" className={"text-[7px] " + (live ? "text-ok" : "text-muted")} />
        {live ? "Live · 5s" : "Paused"}
      </button>

      {actions}
    </div>
  );
}
