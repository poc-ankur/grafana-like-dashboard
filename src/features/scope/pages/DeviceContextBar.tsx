/**
 * Device context bar.
 *
 * Picking a device re-reads the whole dashboard at a different level (one
 * device's raw series instead of fleet aggregates), but the only trace of that
 * used to be a dropdown value and a chip hidden below xl: nothing said "you are
 * somewhere deeper", and the way back was a dropdown option. This is the missing
 * orientation: a breadcrumb that names the level, the device's identity and
 * health, and a one-click way back. It lives inside the sticky scope bar so it
 * is in view however far the board has been scrolled.
 *
 * Health is a word plus a colour, never colour alone. It also says plainly that
 * panels pinned to the fleet keep showing the fleet, so a fleet-wide table beside
 * a device's charts is not misread as that device's data.
 */

import { getDevice, FLEETS, type HealthClass } from "../../../shared/catalog/fleet";
import { Icon } from "../../../shared/ui/Icon";
import { useScope } from "../../../shared/scope/scopeStore";

const HEALTH_STYLE: Record<HealthClass, string> = {
  live: "text-ok-ink",
  degraded: "text-warn-ink",
  stale: "text-warn-ink",
  dead: "text-crit-ink",
};

export function DeviceContextBar() {
  const deviceId = useScope((s) => s.deviceId);
  const fleetId = useScope((s) => s.fleetId);
  const setDevice = useScope((s) => s.setDevice);

  const device = deviceId ? getDevice(deviceId) : undefined;
  const fleetName = FLEETS.find((f) => f.id === fleetId)?.name ?? fleetId;

  return (
    <>
      {/* Present before it has content, so the change is announced, not skipped. */}
      <div role="status" className="sr-only">
        {deviceId ? `Now viewing device ${deviceId}. Use Back to fleet to return.` : ""}
      </div>

      {deviceId && (
        <nav
          aria-label="Scope path"
          className="flex flex-wrap items-center gap-x-3 gap-y-1.5 border-t border-line bg-accent-weak px-5 py-2 text-[13px] text-ink"
        >
          <button
            type="button"
            data-guide="back"
            onClick={() => setDevice(null)}
            className="inline-flex min-h-[32px] items-center gap-1.5 rounded-[var(--radius-control)] border border-accent-mark bg-surface px-2.5 text-[13px] font-medium text-accent-text hover:bg-sunken"
          >
            <Icon name="chevronLeft" className="text-[10px]" />
            Back to fleet
          </button>

          <ol className="flex items-center gap-2">
            {/* On a phone the row above already names the project, and Back does the same. */}
            <li className="max-sm:hidden">
              <button type="button" onClick={() => setDevice(null)} className="text-accent-text underline-offset-2 hover:underline">
                {fleetName}
              </button>
            </li>
            <li aria-hidden="true" className="text-muted max-sm:hidden">
              <Icon name="chevronRight" className="text-[9px]" />
            </li>
            <li aria-current="page" className="font-mono font-semibold">
              {deviceId}
            </li>
          </ol>

          {device && (
            <p className="flex flex-wrap items-center gap-x-2 text-[12px] text-muted">
              <span>
                {device.model} · {device.region}
              </span>
              <span className={`inline-flex items-center gap-1 font-medium ${HEALTH_STYLE[device.health]}`}>
                <Icon name="dot" className="text-[7px]" />
                {device.health}
              </span>
            </p>
          )}

          <p className="hidden flex-1 text-right text-[12px] text-muted lg:block">
            Charts show this one device. Panels pinned to the fleet stay fleet-wide.
          </p>
        </nav>
      )}
    </>
  );
}
