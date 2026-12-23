/**
 * Scope store.
 *
 * The one thing worth a dedicated test here: switching fleets must not leave
 * a filter behind that silently matches nothing in the new fleet.
 */

import { beforeEach, describe, expect, it } from "vitest";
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
