/**
 * Scope store.
 *
 * The one thing worth a dedicated test here: switching fleets must not leave
 * a filter behind that silently matches nothing in the new fleet.
 */

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { useScope } from "./scopeStore";

beforeEach(() => {
  useScope.setState({
    scope: "fleet",
    fleetId: "zypp-del",
    deviceId: null,
    region: null,
    range: "6h",
    live: true,
    tick: 0,
  });
});

describe("setFleet", () => {
  it("clears a region carried over from the old fleet", () => {
    useScope.getState().setRegion("Delhi NCR");
    useScope.getState().setFleet("lectrix-blr");

    expect(useScope.getState().fleetId).toBe("lectrix-blr");
    // "Delhi NCR" is Metro Delivery 2W's region, not City Commuter 2W's — carrying
    // it over would match nothing, while the region control still read
    // something other than "All regions".
    expect(useScope.getState().region).toBeNull();
  });

  it("clears the selected device, same as before", () => {
    useScope.getState().setDevice("ZYPP-DEL-0001");
    useScope.getState().setFleet("lectrix-blr");
    expect(useScope.getState().deviceId).toBeNull();
    expect(useScope.getState().scope).toBe("fleet");
  });
});

/**
 * The clock. Panels end their query window at `now`, and read it from here
 * instead of calling Date.now() while rendering (which made a panel's output
 * depend on when React happened to call it). So `now` has to move whenever a
 * window should: on each live tick and on every scope change.
 */
describe("scope store clock", () => {
  const T0 = 1_800_000_000_000;

  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(T0);
    useScope.setState({ now: T0 });
  });

  afterEach(() => vi.useRealTimers());

  const later = (ms: number) => vi.setSystemTime(T0 + ms);

  it("moves forward on every live tick, together with the tick count", () => {
    later(5_000);
    useScope.getState().bump();
    expect(useScope.getState().now).toBe(T0 + 5_000);
    expect(useScope.getState().tick).toBe(1);
  });

  it.each([
    ["changing the range", () => useScope.getState().setRange("24h")],
    ["changing the region", () => useScope.getState().setRegion("Delhi NCR")],
    ["picking a device", () => useScope.getState().setDevice("ZYPP-DEL-0001")],
    ["switching fleet", () => useScope.getState().setFleet("lectrix-blr")],
    ["pausing or resuming live", () => useScope.getState().toggleLive()],
  ])("moves forward on %s, so a new window never ends in the past", (_name, act) => {
    later(90_000);
    act();
    expect(useScope.getState().now).toBe(T0 + 90_000);
  });

  // Regression: on load the URL is applied by calling the setters with the values
  // already in place. Each call used to move the clock, which gives every panel a
  // new query window, which aborts and restarts every in-flight query; under load
  // that starved the high-priority ones and left Orbit on "Loading fleet health".
  it.each([
    ["the same range", () => useScope.getState().setRange("6h")],
    ["the same fleet, with no device or region to clear", () => useScope.getState().setFleet("zypp-del")],
    ["the same (empty) region", () => useScope.getState().setRegion(null)],
    ["the same (empty) device", () => useScope.getState().setDevice(null)],
  ])("does not move the clock when set to %s", (_name, act) => {
    later(90_000);
    const before = useScope.getState();
    act();
    expect(useScope.getState().now).toBe(T0);
    // Nothing changed at all, so subscribers are not even notified.
    expect(useScope.getState()).toBe(before);
  });

  it("still moves the clock when switching to the same fleet clears a device", () => {
    useScope.setState({ deviceId: "ZYPP-DEL-0001", scope: "device" });
    later(90_000);
    useScope.getState().setFleet("zypp-del");
    expect(useScope.getState().deviceId).toBeNull();
    expect(useScope.getState().now).toBe(T0 + 90_000);
  });

  it("does not move on its own", () => {
    later(60_000);
    expect(useScope.getState().now).toBe(T0);
  });
});
