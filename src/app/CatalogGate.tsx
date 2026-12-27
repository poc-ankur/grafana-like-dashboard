/**
 * Nothing that names a device can render before the catalog has arrived, so the
 * app waits here for it, and says so plainly when it cannot be had.
 */

import { useCallback, useEffect, useState, type ReactNode } from 'react'
import { ApiFailure, type ApiError } from '../shared/api/apiError'
import { loadedCatalogVersion } from '../shared/catalog/snapshot'
import { ensureCatalog } from './ensureCatalog'
import { ErrorPage, errorPrimaryClass } from './ErrorPage'

export function CatalogGate({ children }: { children: ReactNode }) {
  const [state, setState] = useState<'loading' | 'ready' | 'failed'>(() => (loadedCatalogVersion() === null ? 'loading' : 'ready'))

  const [error, setError] = useState<ApiError | null>(null)

  const load = useCallback(() => {
    ensureCatalog().then(
      () => setState('ready'),
      (reason: unknown) => {
        setError(reason instanceof ApiFailure ? reason.error : null)
        setState('failed')
      },
    )
  }, [])

  useEffect(() => {
    if (loadedCatalogVersion() === null) load()
  }, [load])

  if (state === 'ready') return children
  if (state === 'failed') {
    const retry = () => {
      setState('loading')
      load()
    }
    return <Unreachable what="your fleets and devices" error={error} onRetry={retry} />
  }
  return <div role="status" aria-label="Loading BytePrism" className="min-h-screen bg-canvas" />
}

export function Unreachable({ what, error, onRetry }: { what: string; error: ApiError | null; onRetry: () => void }) {
  return (
    <main className="flex min-h-screen items-center justify-center bg-canvas">
      <div role="alert" className="w-full">
        <ErrorPage
          kind="no-answer"
          what={what}
          error={error}
          primary={
            <button type="button" onClick={onRetry} className={errorPrimaryClass}>
              Try again
            </button>
          }
        />
      </div>
    </main>
  )
}
