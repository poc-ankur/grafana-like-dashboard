/**
 * Scope bar.
 *
 * One row that every panel obeys: project, device, region, time range. Grafana
 * splits this across a time picker, a template-variable config screen and
 * per-panel overrides; here the controls are visible chips and there is nowhere
 * else to look.
 *
 * It is also the page's one toolbar: sticky, scope on the left, what you can do
 * on the right. The page's own actions are handed in. It measures itself, not the
 * window, because the sidebar and the chat both take from its width: where one
 * row fits, the fields give up width before anything wraps.
 *
 * On a phone those controls stacked five rows deep and stayed there while the
 * page scrolled. There they fold behind one row that says what the scope is.
 *
 * Picking a device is also what switches the dashboard from fleet scope to
 * device scope — the same panels, re-interpreted.
 */

import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { devicesIn, FLEETS, getDevice, getFleet } from "../../../shared/catalog/fleet";
import { RANGES } from "../../../shared/time";
import { Select } from "../../../shared/ui/Select";
import { SearchSelect } from "../../../shared/ui/SearchSelect";
import { Icon } from "../../../shared/ui/Icon";
import { useScope } from "../../../shared/scope/scopeStore";
import { PHONE_QUERY } from "../../../shared/ui/phone";
import { useMediaQuery } from "../../../shared/ui/useMediaQuery";
import { helpTarget, UNFOLD_EVENT } from "../../../shared/help/targets";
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
  // ticker bumps on a timer, and a whole-store subscription re-rendered the scope
  // bar (and its 40 options) on every bump.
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

  const showRegion = regions.length > 1 || region !== null;

  const phone = useMediaQuery(PHONE_QUERY);
  const [unfolded, setUnfolded] = useState(false);
  const folded = phone && !unfolded;
  const controls = useRef<HTMLDivElement | null>(null);
  // Help and the walkthrough point at these controls by name; see targets.ts.
  useEffect(() => {
    const el = controls.current;
    const unfold = () => setUnfolded(true);
    el?.addEventListener(UNFOLD_EVENT, unfold);
    return () => el?.removeEventListener(UNFOLD_EVENT, unfold);
  }, []);

  // The widths at which every control still fits on one row at its narrowest.
  // The demo chip is rare and wide, so while it shows the row may wrap.
  const oneRow = forcedFault ? "" : showRegion ? "@min-[976px]:flex-nowrap" : "@min-[850px]:flex-nowrap";

  return (
    // Sticky so scope is always one glance away while a long board scrolls.
    // The "force a panel state" demo control is not here any more: it lives in
    // the command palette, and shows below only while it is actually in force.
    <div className="@container sticky top-0 z-20 border-b border-line bg-canvas/95 backdrop-blur">
      {phone && (
        <div className="px-5 py-2">
          <button
            type="button"
            aria-expanded={unfolded}
            aria-controls="scope-controls"
            onClick={() => setUnfolded(!unfolded)}
            className={`${control} flex w-full items-center gap-3 py-1.5 text-left`}
          >
            <span className="min-w-0 flex-1">
              <span className="block truncate font-medium">{project?.name ?? fleetId}</span>
              <span className="block truncate text-[12px] text-muted">
                {[deviceId ?? "All devices", region, range, live ? "Live" : "Paused"].filter(Boolean).join(" · ")}
              </span>
            </span>
            <Icon name={unfolded ? "caretUp" : "caretDown"} className="text-[10px] text-muted" />
            <span className="sr-only">{unfolded ? "Hide filters" : "Change filters"}</span>
          </button>
        </div>
      )}

      <div
        id="scope-controls"
        ref={controls}
        data-folded={folded ? "" : undefined}
        className={`${folded ? "hidden" : "flex"} flex-wrap items-end gap-2 px-5 py-2 ${phone ? "pt-0" : ""} ${oneRow}`}
      >
        {/* Each dropdown is titled: its value alone ("All devices") does not say
            what it narrows. */}
        <span className="flex w-full min-w-[12rem] flex-col gap-0.5 sm:w-[15.5rem]">
          <label className="text-[11px] font-medium text-muted" htmlFor="fleet">
            Fleet
          </label>
          <Select id="fleet" {...helpTarget("project")} className="w-full" value={fleetId} onChange={(e) => setFleet(e.target.value)}>
            {FLEETS.map((f) => (
              <option key={f.id} value={f.id}>
                {f.name} · {f.size} devices
              </option>
            ))}
          </Select>
        </span>

        <span {...helpTarget("device")} className="flex w-full min-w-[10rem] flex-col gap-0.5 sm:w-[13.5rem]">
          <label className="text-[11px] font-medium text-muted" htmlFor="device">
            Device
          </label>
          <SearchSelect
            id="device"
            label="Device"
            options={deviceOptions}
            value={deviceId}
            onChange={setDevice}
            clearLabel="All devices"
            className="w-full"
          />
        </span>

        {/* A fleet with one region has nothing to narrow by, so the control would
            only be a dead choice. It still shows when a region filter is active
            (say, from a link), so that filter can be seen and cleared. */}
        {showRegion && (
          <span className="flex w-full min-w-[7rem] flex-col gap-0.5 sm:w-[10rem]">
            <label className="text-[11px] font-medium text-muted" htmlFor="region">
              Region
            </label>
            <Select id="region" {...helpTarget("region")} className="w-full" value={region ?? ""} onChange={(e) => setRegion(e.target.value || null)}>
              <option value="">All regions</option>
              {regions.map((r) => (
                <option key={r} value={r}>
                  {r}
                </option>
              ))}
            </Select>
          </span>
        )}

        <div
          className="flex w-full shrink-0 items-center gap-0.5 rounded-[var(--radius-control)] border border-line-strong bg-surface p-[3px] sm:w-auto pointer-coarse:p-0"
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
              // A tint and a ring, not the solid accent: solid means "do this",
              // and a chosen range is a state.
              className={
                "min-h-[30px] flex-1 rounded-[6px] px-2.5 text-[13px] pointer-coarse:min-h-[42px] pointer-coarse:min-w-[42px] " +
                (range === r.key ? "bg-accent-weak font-semibold text-ink ring-1 ring-accent-mark ring-inset" : "text-muted hover:text-ink")
              }
            >
              {r.label.replace("Last ", "")}
            </button>
          ))}
        </div>

        <div className="flex w-full shrink-0 flex-wrap items-center gap-2 max-sm:gap-1.5 sm:ml-auto sm:w-auto">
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

          {/* The dot says what is happening, the icon what a press will do. */}
          <button
            type="button"
            {...helpTarget("live")}
            onClick={toggleLive}
            aria-pressed={live}
            title={live ? "Pause live updates" : "Resume live updates"}
            className={`${control} inline-flex items-center justify-center gap-2 whitespace-nowrap max-sm:flex-1 max-sm:px-2`}
          >
            <Icon name="dot" className={"text-[7px] " + (live ? "text-ok" : "text-muted")} />
            {live ? "Live · 30s" : "Paused"}
            <Icon name={live ? "pause" : "play"} className="text-[11px] text-muted" />
          </button>

          {actions}
        </div>
      </div>
      <DeviceContextBar />
    </div>
  );
}
