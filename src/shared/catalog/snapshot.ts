/**
 * The catalog as one value: what the database holds, what /api/catalog returns
 * and what both the browser and the server load into the registries beside this
 * file.
 */

import { loadFleets, type Device, type Fleet, type FleetKind, type OtaPlan, type Rollout } from "./fleet.js";
import { loadRoutes, type Waypoint } from "./routes.js";
import { loadStreams, type StreamSpec } from "./streams.js";

export interface CatalogSnapshot {
  /** Raised by the database on every catalog change. */
  version: number;
  fleets: Fleet[];
  /** `ota` is for the query engine and is not sent to the browser. */
  devices: Array<Device & { ota?: OtaPlan }>;
  streams: StreamSpec[];
  routes: Record<string, readonly Waypoint[]>;
  rollouts: Partial<Record<Exclude<FleetKind, "platform">, Rollout>>;
}

let loaded: number | null = null;

/** The version in memory, or null before anything has been loaded. */
export function loadedCatalogVersion(): number | null {
  return loaded;
}

export function loadCatalog(snapshot: CatalogSnapshot): void {
  loadStreams(snapshot.streams);
  loadRoutes(snapshot.routes);
  loadFleets(snapshot.fleets, snapshot.devices, snapshot.rollouts);
  loaded = snapshot.version;
}
