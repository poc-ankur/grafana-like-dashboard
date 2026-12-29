/** The whole starting catalog, as one snapshot. Server and tests only. */

import type { CatalogSnapshot } from "../../src/shared/catalog/snapshot.js";
import { SEED_CITY_LOOPS } from "./cityLoops.js";
import { buildDevices, FLEETS, ROLLOUTS } from "./fleets.js";
import { SEED_ROUTES } from "./routes.js";
import { SEED_STREAMS } from "./streams.js";

export function seedCatalog(): CatalogSnapshot {
  return {
    version: 1,
    fleets: structuredClone(FLEETS) as CatalogSnapshot["fleets"],
    devices: buildDevices(),
    streams: structuredClone(SEED_STREAMS) as CatalogSnapshot["streams"],
    routes: structuredClone({ ...SEED_ROUTES, ...SEED_CITY_LOOPS }),
    rollouts: structuredClone(ROLLOUTS),
  };
}
