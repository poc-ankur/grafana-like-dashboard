/**
 * The national freight project's routes, as [latitude, longitude] waypoints.
 * Enough bends that a truck follows something road-like and stays on land and
 * inside India (checked in movement.test.ts); not survey accuracy.
 */

export type Waypoint = readonly [lat: number, lon: number];

export const FREIGHT_ROUTES: Record<string, readonly Waypoint[]> = {};

/** Replace everything held here. Only `loadCatalog` calls this. */
export function loadRoutes(routes: Record<string, readonly Waypoint[]>): void {
  for (const key of Object.keys(FREIGHT_ROUTES)) delete FREIGHT_ROUTES[key];
  Object.assign(FREIGHT_ROUTES, routes);
}

export const FREIGHT_FLEET_ID = "freight-ind";
