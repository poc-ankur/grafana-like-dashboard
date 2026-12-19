/**
 * Scope bar.
 *
 * One row that every panel obeys: fleet, device, region, time range. Grafana
 * splits this across a time picker, a template-variable config screen and
 * per-panel overrides; here the controls are visible chips and there is nowhere
 * else to look.
 *
 * Picking a device is also what switches the dashboard from fleet scope to
 * device scope — the same panels, re-interpreted.
 */

import { devicesIn, FLEETS, getDevice } from "../../../shared/catalog/fleet";
import { RANGES } from "../../../shared/time";
import { useScope } from "../data/scopeStore";
import { useUi } from "../../../app/uiStore";
import { Icon } from "../../../shared/ui/Icon";

// border-line-strong, not border-line: the border is the only boundary these
// controls have (same fill as the surface around them), so it needs the 3:1
// non-text contrast floor, not the panel-edge's decorative one.
const control =
  "min-h-[38px] rounded-full border border-line-strong bg-surface px-4 text-[13px] text-ink";

export function ScopeBar() {
  const { scope, fleetId, deviceId, region, range, live } = useScope();
  const { setFleet, setDevice, setRegion, setRange, toggleLive } = useScope();
  const theme = useUi((s) => s.theme);
  const toggleTheme = useUi((s) => s.toggleTheme);
  const forcedFault = useUi((s) => s.forcedFault);
  const setForcedFault = useUi((s) => s.setForcedFault);

  // A short, readable slice — the full picker with search arrives in Phase 2.
  const devices = devicesIn(fleetId).slice(0, 40);
  const regions = [...new Set(devicesIn(fleetId).map((d) => d.region))];

  // The currently-scoped device can come from outside that slice — picked
  // from a table row, say. The <select> must still show it, or the control
  // silently lies: it would fall back to "All devices (fleet scope)" while
  // every panel on the page is actually reading one device.
  const selectedDevice = deviceId ? getDevice(deviceId) : undefined;
  const deviceOptions = selectedDevice && !devices.some((d) => d.id === selectedDevice.id) ? [selectedDevice, ...devices] : devices;

  return (
    <div className="flex flex-wrap items-center gap-2 bg-canvas px-5 pb-3">
      <label className="sr-only" htmlFor="fleet">
        Fleet
      </label>
      <select id="fleet" className={control} value={fleetId} onChange={(e) => setFleet(e.target.value)}>
        {FLEETS.map((f) => (
          <option key={f.id} value={f.id}>
            {f.name} · {f.size}
          </option>
        ))}
      </select>

      <label className="sr-only" htmlFor="device">
        Device
      </label>
      <select
        id="device"
        className={control}
        value={deviceId ?? ""}
        onChange={(e) => setDevice(e.target.value || null)}
      >
        <option value="">All devices (fleet scope)</option>
        {deviceOptions.map((d) => (
          <option key={d.id} value={d.id}>
            {d.id}
            {d.health !== "live" ? ` · ${d.health}` : ""}
          </option>
        ))}
      </select>

      <label className="sr-only" htmlFor="region">
        Region
      </label>
      <select id="region" className={control} value={region ?? ""} onChange={(e) => setRegion(e.target.value || null)}>
        <option value="">All regions</option>
        {regions.map((r) => (
          <option key={r} value={r}>
            {r}
          </option>
        ))}
      </select>

      <div className="flex items-center gap-1 rounded-full border border-line-strong bg-surface p-1" role="group" aria-label="Time range">
        {RANGES.map((r) => (
          <button
            key={r.key}
            type="button"
            aria-pressed={range === r.key}
            onClick={() => setRange(r.key)}
            className={
              range === r.key
                ? "min-h-[30px] rounded-full bg-accent px-3 text-[12px] font-medium text-accent-ink"
                : "min-h-[30px] rounded-full px-3 text-[12px] text-muted hover:text-ink"
            }
          >
            {r.label.replace("Last ", "")}
          </button>
        ))}
      </div>

      <span className="flex-1" />

      <span
        className="rounded-full bg-accent-weak px-2.5 py-1 font-mono text-[12px] text-ink"
        title="Fleet scope aggregates; device scope shows raw series"
      >
        {scope} scope
      </span>

      <label className="sr-only" htmlFor="fault">
        Force a panel state
      </label>
      <select
        id="fault"
        className={control}
        value={forcedFault ?? ""}
        onChange={(e) => setForcedFault((e.target.value || null) as typeof forcedFault)}
        title="Demo control: force every panel into one state"
      >
        <option value="">No forced state</option>
        <option value="slow">Force slow</option>
        <option value="empty">Force empty</option>
        <option value="error">Force error</option>
      </select>

      <button type="button" onClick={toggleLive} aria-pressed={live} className={control}>
        {live ? "Live" : "Paused"}
      </button>

      <button type="button" onClick={toggleTheme} className={control} aria-label={`Switch to ${theme === "light" ? "dark" : "light"} theme`}>
        <Icon name={theme === "light" ? "moon" : "sun"} className="mr-1.5 text-[12px]" />
        {theme === "light" ? "Dark" : "Light"}
      </button>
    </div>
  );
}
