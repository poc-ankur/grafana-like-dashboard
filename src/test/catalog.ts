/** Every test starts with the seeded catalog loaded, as the app does after boot. */

import { seedCatalog } from "../../db/seed/catalog";
import { loadCatalog } from "../shared/catalog/snapshot";

loadCatalog(seedCatalog());
