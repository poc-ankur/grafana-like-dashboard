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

import { useMemo, type ReactNode } from "react";
import { devicesIn, FLEETS, getDevice, getFleet } from "../../../shared/catalog/fleet";
import { RANGES } from "../../../shared/time";
import { Select } from "../../../shared/ui/Select";
import { SearchSelect } from "../../../shared/ui/SearchSelect";
import { Icon } from "../../../shared/ui/Icon";
import { useScope } from "../../../shared/scope/scopeStore";
import { helpTarget } from "../../../shared/help/targets";
import { useGuide } from "../../../app/guideStore";
import { useUi } from "../../../app/uiStore";
import { DeviceContextBar } from "./DeviceContextBar";

// border-line-strong, not border-line: the border is the only boundary these
// controls have (same fill as the surface around them), so it needs the 3:1
// non-text contrast floor, not the panel-edge's decorative one.
const control =
  "min-h-[var(--control-height)] rounded-[var(--radius-control)] border border-line-strong bg-surface px-3 text-[13px] text-ink hover:bg-sunken";

const FAULT_LABEL = { slow: "slow", empty: "empty", error: "error" } as const;

export function ScopeBar({ actions }: { actions?: ReactNode }) {
  // One selector each, never the whole store: it carries `tick`, which the live
  // ticker bumps every 5s, and a whole-store subscription re-rendered the scope
  // bar (and its 40 options) on every bump.
  const scope = useScope((s) => s.scope);
  const fleetId = useScope((s) => s.fleetId);
  const deviceId = useScope((s) => s.deviceId);
  const region = useScope((s) => s.region);
  const range = useScope((s) => s.range);
  const live = useScope((s) => s.live);
  const setFleet = useScope((s) => s.setFleet);
  const setDevice = useScope((s) => s.setDevice);
  const setRegion = useScope((s) => s.setRegion);
  const setRange = useScope((s) => s.setRange);
  const noticed = useGuide((s) => s.noticed);
  const toggleLive = useScope((s) => s.toggleLive);
  const forcedFault = useUi((s) => s.forcedFault);
  const setForcedFault = useUi((s) => s.setForcedFault);

  const fleetDevices = devicesIn(fleetId);
  const regions = useMemo(() => [...new Set(fleetDevices.map((d) => d.region))], [fleetDevices]);
  const project = getFleet(fleetId);

  // Every device in the fleet is searchable (the list used to stop at the first
  // 40, which left most of them unreachable). The scoped device is always in the
  // list even if it somehow is not in this fleet's, so the control can never
  // show "All devices" while every panel is actually reading one.
  const deviceOptions = useMemo(() => {
    const options = fleetDevices.map((d) => ({ value: d.id, label: d.health === "live" ? d.id : `${d.id} · ${d.health}` }));
    const scoped = deviceId ? getDevice(deviceId) : undefined;
    if (scoped && !fleetDevices.some((d) => d.id === scoped.id)) {
      options.unshift({ value: scoped.id, label: scoped.health === "live" ? scoped.id : `${scoped.id} · ${scoped.health}` });
    }
    return options;
  }, [fleetDevices, deviceId]);

  return (
    // Sticky so scope is always one glance away while a long board scrolls.
    // The "force a panel state" demo control is not here any more: it lives in
    // the command palette, and shows below only while it is actually in force.
    <div className="sticky top-0 z-20 border-b border-line bg-canvas/95 backdrop-blur">
    <div className="flex flex-wrap items-center gap-2 px-5 py-2.5">
      {/* Bytebeam's word for a tenant's device group is "project"; the id
          stays fleetId in the store and URL so links keep working. */}
      <label className="sr-only" htmlFor="fleet">
        Project
      </label>
      <Select id="fleet" {...helpTarget("project")} value={fleetId} onChange={(e) => setFleet(e.target.value)}>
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

      <span {...helpTarget("device")} className="inline-flex">
      <SearchSelect
        id="device"
        label="Device"
        options={deviceOptions}
        value={deviceId}
        onChange={setDevice}
        clearLabel="All devices"
        className="w-[15.5rem]"
      />
      </span>

      {/* A fleet with one region has nothing to narrow by, so the control would
          only be a dead choice. It still shows when a region filter is active
          (say, from a link), so that filter can be seen and cleared. */}
      {(regions.length > 1 || region !== null) && (
        <>
          <label className="sr-only" htmlFor="region">
            Region
          </label>
          <Select id="region" {...helpTarget("region")} value={region ?? ""} onChange={(e) => setRegion(e.target.value || null)}>
            <option value="">All regions</option>
            {regions.map((r) => (
              <option key={r} value={r}>
                {r}
              </option>
            ))}
          </Select>
        </>
      )}

      <div
        className="flex items-center gap-0.5 rounded-[var(--radius-control)] border border-line-strong bg-surface p-[3px]"
        role="group"
        aria-label="Time range"
        {...helpTarget("range")}
      >
        {RANGES.map((r) => (
          <button
            key={r.key}
            type="button"
            aria-pressed={range === r.key}
            onClick={() => {
              if (range !== r.key) noticed("range-changed");
              setRange(r.key);
            }}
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
          title="Demo mode: every panel is showing one test state. Click to turn it off."
        >
          Demo mode: {FAULT_LABEL[forcedFault]}
          <Icon name="close" className="text-[10px]" />
          <span className="sr-only">Clear the forced panel state</span>
        </button>
      )}

      <span
        className="hidden rounded-full bg-accent-weak px-2.5 py-1 text-[12px] text-ink xl:inline"
        title="All devices are combined; a single device shows its own readings"
      >
        {scope} scope
      </span>

      <button type="button" {...helpTarget("live")} onClick={toggleLive} aria-pressed={live} className={`${control} inline-flex items-center gap-2`}>
        <Icon name="dot" className={"text-[7px] " + (live ? "text-ok" : "text-muted")} />
        {live ? "Live · 5s" : "Paused"}
      </button>

      {actions}
    </div>
    <DeviceContextBar />
    </div>
  );
}
