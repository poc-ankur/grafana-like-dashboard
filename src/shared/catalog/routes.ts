/**
 * The routes vehicles follow, as [latitude, longitude] waypoints.
 *
 * The national freight project's have enough bends that a truck follows
 * something road-like and stays on land and inside India (checked in
 * movement.test.ts); not survey accuracy. City loops follow real streets and
 * are stored beside them under names like "Bengaluru/1".
 */

export type Waypoint = readonly [lat: number, lon: number];

export const FREIGHT_ROUTES: Record<string, readonly Waypoint[]> = {};

/** Closed loops scooters ride, by region. Empty for a database that has not had
 *  the city-loops migration, whose scooters then stay near their home point. */
export const CITY_LOOPS: Record<string, ReadonlyArray<readonly Waypoint[]>> = {};

/** Replace everything held here. Only `loadCatalog` calls this. */
export function loadRoutes(routes: Record<string, readonly Waypoint[]>): void {
  for (const held of [FREIGHT_ROUTES, CITY_LOOPS]) for (const key of Object.keys(held)) delete held[key];
  for (const [name, points] of Object.entries(routes)) {
    const [region, loop] = name.split("/");
    if (region && loop) CITY_LOOPS[region] = [...(CITY_LOOPS[region] ?? []), points];
    else FREIGHT_ROUTES[name] = points;
  }
}

export const FREIGHT_FLEET_ID = "freight-ind";
