/** Fetches the catalog once. Anything that runs module code built on it waits here. */

import { ApiFailure } from '../shared/api/apiError'
import { request } from '../shared/api/request'
import { FLEETS, getFleet } from '../shared/catalog/fleet'
import { loadCatalog, loadedCatalogVersion, type CatalogSnapshot } from '../shared/catalog/snapshot'
import { useScope } from '../shared/scope/scopeStore'

let loading: Promise<void> | null = null

async function fetchCatalog(): Promise<void> {
  const reply = await request<CatalogSnapshot>('/api/catalog')
  if (!reply.ok) throw new ApiFailure('Could not load the catalog', reply.error)
  loadCatalog(reply.data)
  // The project the app opens on may have been removed from the database.
  const { fleetId, setFleet } = useScope.getState()
  if (!getFleet(fleetId) && FLEETS[0]) setFleet(FLEETS[0].id)
}

export function ensureCatalog(): Promise<void> {
  if (loadedCatalogVersion() !== null) return Promise.resolve()
  return (loading ??= fetchCatalog().finally(() => {
    loading = null
  }))
}
