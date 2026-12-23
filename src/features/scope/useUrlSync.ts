/**
 * URL synchronisation.
 *
 * The whole scope lives in the address bar, so a stale battery on one fleet at
 * one hour is a link somebody can paste into a ticket. Grafana does this too;
 * the difference is that here it covers the filters as well, because the
 * filters are not hidden in a variables screen.
 */

import { useEffect, useRef } from "react";
import { useScope } from "../../shared/scope/scopeStore";
import { canonicalRegion, FLEETS, getDevice } from "../../shared/catalog/fleet";
import { RANGES, type RangeKey } from "../../shared/time";

export function readScopeFromUrl(): Partial<{
  fleetId: string;
  deviceId: string | null;
  region: string | null;
  range: RangeKey;
}> {
  const params = new URLSearchParams(window.location.search);
  const out: ReturnType<typeof readScopeFromUrl> = {};

  // An unknown fleet id (a stale link, a typo) is dropped rather than
  // adopted — every panel would otherwise land on "no devices match" with no
  // control on the page able to explain or recover from it.
  const fleet = params.get("fleet");
  if (fleet && FLEETS.some((f) => f.id === fleet)) out.fleetId = fleet;

  if (params.has("device")) {
    const device = params.get("device");
    out.deviceId = device && getDevice(device) ? device : null;
  }
  // canonicalRegion: a link shared before "Bangalore" became "Bengaluru"
  // still opens on those devices instead of "no devices match".
  if (params.has("region")) {
    const region = params.get("region");
    out.region = region ? canonicalRegion(region) : null;
  }

  const range = params.get("range");
  if (range && RANGES.some((r) => r.key === range)) out.range = range as RangeKey;

  return out;
}

export function useUrlSync(): void {
  // Selectors for the four values the URL mirrors; the actions are read from
  // the store when needed. The whole store would also re-render this on every
  // live-ticker bump.
  const fleetId = useScope((s) => s.fleetId);
  const deviceId = useScope((s) => s.deviceId);
  const region = useScope((s) => s.region);
  const range = useScope((s) => s.range);
  const applied = useRef(false);

  // Read once on mount, before the first query goes out.
  useEffect(() => {
    if (applied.current) return;
    applied.current = true;
    const scope = useScope.getState();
    const parsed = readScopeFromUrl();
    const targetFleetId = parsed.fleetId ?? scope.fleetId;
    if (parsed.fleetId) scope.setFleet(parsed.fleetId);
    if (parsed.region !== undefined) scope.setRegion(parsed.region);
    if (parsed.deviceId !== undefined) {
      // A device that exists but belongs to a different fleet than the one
      // we are landing on is just as unusable as an unknown one — drop it
      // rather than hand the scope bar a selection it cannot honestly show.
      const device = parsed.deviceId ? getDevice(parsed.deviceId) : null;
      scope.setDevice(device && device.fleetId === targetFleetId ? device.id : null);
    }
    if (parsed.range) scope.setRange(parsed.range);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Write on change. replaceState, not pushState: a filter tweak should not
  // fill the back button with twenty entries. Starts from the URL's current
  // params rather than an empty set, so a key this hook does not own (the
  // active Dashboards view, synced separately — see app/useDashViewUrlSync.ts)
  // survives a scope change instead of being silently dropped.
  useEffect(() => {
    if (!applied.current) return;
    const params = new URLSearchParams(window.location.search);
    params.set("fleet", fleetId);
    params.set("range", range);
    if (deviceId) params.set("device", deviceId);
    else params.delete("device");
    if (region) params.set("region", region);
    else params.delete("region");
    const next = `${window.location.pathname}?${params.toString()}`;
    if (next !== `${window.location.pathname}${window.location.search}`) {
      window.history.replaceState(null, "", next);
    }
  }, [fleetId, deviceId, region, range]);
}
