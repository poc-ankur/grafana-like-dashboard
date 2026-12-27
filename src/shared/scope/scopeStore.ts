/**
 * Scope store.
 *
 * Fleet, device, region and time range — the controls every panel inherits.
 * Kept in its own slice so that changing a filter re-renders the panels that
 * read it and nothing else; panels subscribe through selectors rather than to
 * the whole store.
 */

import { create } from "zustand";
import { serverNow, type RangeKey } from "../time";

export type DashboardScope = "fleet" | "device";

interface ScopeState {
  scope: DashboardScope;
  fleetId: string;
  deviceId: string | null;
  region: string | null;
  range: RangeKey;
  /** Bumped by the live ticker; panels depend on it to refetch. */
  tick: number;
  /**
   * The clock every query window ends at. It lives here, not in each panel's
   * render, because reading the clock while rendering is impure: it made a
   * panel's output depend on when React happened to call it. It is refreshed on
   * every live tick and on every scope change, so a window is always as fresh
   * as the last thing that should have moved it, and panels stay pure.
   */
  now: number;
  live: boolean;

  setFleet: (fleetId: string) => void;
  setDevice: (deviceId: string | null) => void;
  setRegion: (region: string | null) => void;
  setRange: (range: RangeKey) => void;
  toggleLive: () => void;
  bump: () => void;
}

export const useScope = create<ScopeState>((set) => ({
  scope: "fleet",
  fleetId: "zypp-del",
  deviceId: null,
  region: null,
  range: "6h",
  tick: 0,
  now: serverNow(),
  live: true,

  // Region is cleared along with device: a region from the old fleet is not
  // guaranteed to exist in the new one, and a leftover value that silently
  // matches nothing would strand every panel on an empty dashboard while the
  // region control itself still reads "All regions".
  setFleet: (fleetId) => set((s) =>
      // Setting what is already set changes nothing, and must not move the clock
      // (see `now`): the URL is applied on load through these setters.
      s.fleetId === fleetId && s.deviceId === null && s.region === null && s.scope === "fleet"
        ? s
        : { fleetId, deviceId: null, region: null, scope: "fleet", now: serverNow() },
    ),
  // Picking a device is what switches the dashboard into device scope — one
  // dashboard definition, two reading levels.
  setDevice: (deviceId) =>
    set((s) => (s.deviceId === deviceId ? s : { deviceId, scope: deviceId ? "device" : "fleet", now: serverNow() })),
  setRegion: (region) => set((s) => (s.region === region ? s : { region, now: serverNow() })),
  setRange: (range) => set((s) => (s.range === range ? s : { range, now: serverNow() })),
  toggleLive: () => set((s) => ({ live: !s.live, now: serverNow() })),
  bump: () => set((s) => ({ tick: s.tick + 1, now: serverNow() })),
}));
