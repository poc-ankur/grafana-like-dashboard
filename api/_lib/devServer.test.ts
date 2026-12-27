/**
 * The dev-only bridge that lets `npm run dev` serve /api/assistant: Node's
 * request in, the handler's Response out. Plain objects stand in for Node's.
 */

import { describe, expect, it, vi } from 'vitest'
import { handlerOf, routeName, toWebRequest, writeWebResponse } from './devServer'

const nodeRequest = (over: Record<string, unknown> = {}, chunks: (string | Uint8Array)[] = []) => ({
  method: 'POST',
  headers: { host: 'localhost:5173', origin: 'http://localhost:5173', 'content-type': 'application/json' },
  originalUrl: '/api/assistant',
  async *[Symbol.asyncIterator]() {
    for (const c of chunks) yield c
  },
  ...over,
})

describe('toWebRequest', () => {
  it('rebuilds the method, URL, headers and the whole streamed body', async () => {
    const req = await toWebRequest(nodeRequest({}, ['{"prompt":', new TextEncoder().encode('"soc"}')]))

    expect(req.method).toBe('POST')
    expect(req.url).toBe('http://localhost:5173/api/assistant')
    expect(req.headers.get('origin')).toBe('http://localhost:5173')
    expect(await req.text()).toBe('{"prompt":"soc"}')
  })

  it('joins a header that arrived as a list', async () => {
    const req = await toWebRequest(nodeRequest({ headers: { host: 'h', 'x-forwarded-for': ['1.1.1.1', '2.2.2.2'] } }))
    expect(req.headers.get('x-forwarded-for')).toBe('1.1.1.1, 2.2.2.2')
  })

  it('sends no body for a GET', async () => {
    const req = await toWebRequest(nodeRequest({ method: 'GET' }, ['ignored']))
    expect(req.method).toBe('GET')
    expect(await req.text()).toBe('')
  })

  // Vite mounts the middleware under /api/assistant and rewrites req.url to "/".
  it('uses the original URL, not the one the middleware mount rewrote', async () => {
    const req = await toWebRequest(nodeRequest({ originalUrl: '/api/assistant?x=1', url: '/' }))
    expect(new URL(req.url).pathname).toBe('/api/assistant')
  })
})

describe('writeWebResponse', () => {
  it('writes the status, headers and body', async () => {
    const res = { statusCode: 0, setHeader: vi.fn(), end: vi.fn() }

    await writeWebResponse(res, new Response('{"ok":true}', { status: 429, headers: { 'retry-after': '30', 'content-type': 'application/json' } }))

    expect(res.statusCode).toBe(429)
    expect(res.setHeader).toHaveBeenCalledWith('retry-after', '30')
    expect(new TextDecoder().decode(res.end.mock.calls[0]![0])).toBe('{"ok":true}')
  })
})

describe('which file answers a request', () => {
  it('takes a route from the path, and never from a helper folder or a nested path', () => {
    expect(routeName('/api/query?v=1')).toBe('query')
    expect(routeName('/api/workspace')).toBe('workspace')
    expect(routeName('/api/_lib/db')).toBeNull()
    expect(routeName('/api/a/b')).toBeNull()
    expect(routeName('/dashboards')).toBeNull()
  })

  it('accepts both handler shapes', () => {
    const fn = async () => new Response()
    expect(handlerOf({ default: fn })).toBe(fn)
    expect(handlerOf({ default: { fetch: fn } })).toBe(fn)
  })
})
