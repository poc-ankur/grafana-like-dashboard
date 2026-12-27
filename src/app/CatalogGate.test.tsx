/** The app waits for the catalog, and says so plainly when it cannot have it. */

import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { seedCatalog } from '../../db/seed/catalog'

afterEach(() => vi.unstubAllGlobals())

/** A fresh page load: nothing in memory yet. */
async function freshGate() {
  vi.resetModules()
  return { gate: await import('./CatalogGate'), fleets: await import('../shared/catalog/fleet') }
}

describe('CatalogGate', () => {
  it('shows the app only once the catalog is loaded', async () => {
    const catalog = seedCatalog()
    vi.stubGlobal('fetch', async () => new Response(JSON.stringify(catalog)))
    const { gate, fleets } = await freshGate()
    render(<gate.CatalogGate>the app</gate.CatalogGate>)

    expect(screen.getByRole('status', { name: 'Loading BytePrism' })).toBeInTheDocument()
    expect(await screen.findByText('the app')).toBeInTheDocument()
    expect(fleets.DEVICES).toHaveLength(catalog.devices.length)
  })

  it('reports a failure and loads on a second try', async () => {
    const fetch = vi.fn().mockResolvedValueOnce(new Response(JSON.stringify({ error: 'something broke', code: 'server_fault', ref: '7f3a91c2' }), { status: 500 })).mockResolvedValue(new Response(JSON.stringify(seedCatalog())))
    vi.stubGlobal('fetch', fetch)
    const { gate } = await freshGate()
    render(<gate.CatalogGate>the app</gate.CatalogGate>)

    expect(await screen.findByRole('alert')).toHaveTextContent('did not return your fleets and devices')
    // What broke, in plain words, with what finds it in the server's log.
    expect(screen.getByRole('heading', { level: 1, name: 'We blew a fuse.' })).toBeVisible()
    expect(screen.getByText('Error 500')).toBeVisible()
    expect(screen.getByRole('alert')).toHaveTextContent('Something broke on the server. Try again. Nothing is shown rather than out-of-date figures.')
    expect(screen.getByText('7f3a91c2')).toBeVisible()
    expect(screen.queryByText('the app')).toBeNull()
    await userEvent.click(screen.getByRole('button', { name: 'Try again' }))
    await waitFor(() => expect(screen.getByText('the app')).toBeInTheDocument())
  })
})
