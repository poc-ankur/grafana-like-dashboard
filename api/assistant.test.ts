/**
 * The /api/assistant handler end to end, with the upstream model faked: every
 * status it can return, and proof that a refused caller never costs a model call.
 */

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const HOST = 'byteprism.vercel.app'
const said = (text: string) => ({
  messages: [{ role: 'user', text }],
  panel: null,
  panels: [],
  scope: { project: 'Metro Delivery 2W', kind: 'two_wheeler', range: '6h', deviceSelected: false },
})
let handler: (request: Request) => Promise<Response>
let upstream: ReturnType<typeof vi.fn>

function call(init: { body?: unknown; origin?: string | null; method?: string; headers?: Record<string, string>; raw?: string } = {}) {
  const headers: Record<string, string> = { host: HOST, 'content-type': 'application/json', ...init.headers }
  if (init.origin !== null) headers.origin = init.origin ?? `https://${HOST}`
  return handler(
    new Request(`https://${HOST}/api/assistant`, {
      method: init.method ?? 'POST',
      headers,
      body: init.method === 'GET' ? undefined : (init.raw ?? JSON.stringify(init.body ?? said('pack temperature last 6 hours'))),
    }),
  )
}

/** Every call from now on gets a fresh response (a body can be read only once). */
const alwaysAnswers = (make: () => Response) => upstream.mockImplementation(() => Promise.resolve(make()))

const modelSays = (text: string) =>
  upstream.mockResolvedValueOnce(new Response(JSON.stringify({ content: [{ type: 'text', text }] }), { status: 200 }))

beforeEach(async () => {
  vi.resetModules() // a fresh rate limiter for every test
  await import('../src/test/catalog')
  vi.stubEnv('ANTHROPIC_API_KEY', 'test-key')
  upstream = vi.fn()
  vi.stubGlobal('fetch', upstream)
  handler = (await import('./assistant')).default
})

afterEach(() => {
  vi.unstubAllEnvs()
  vi.unstubAllGlobals()
})

describe('/api/assistant', () => {
  it('turns a message into one known intent, and drops the rest', async () => {
    modelSays('{"intent":"create","viz":"timeseries","stream":"battery","field":"cell_temp_max_c","injected":"<script>"}')

    const res = await call()

    expect(res.status).toBe(200)
    expect(await res.json()).toEqual({ intent: 'create', viz: 'timeseries', stream: 'battery', field: 'cell_temp_max_c' })
  })

  it('shows the model the server-built catalog, whatever the browser sends', async () => {
    modelSays('{"intent":"help"}')
    await call({ body: { ...said('soc'), catalog: [{ stream: 'attacker-stream' }] } })

    const sent = JSON.parse((upstream.mock.calls[0]![1] as { body: string }).body)
    expect(sent.system).toContain('"key":"soc_pct"')
    expect(sent.system).not.toContain('attacker-stream')
    expect(JSON.stringify(sent.messages)).not.toContain('attacker-stream')
  })

  it('asks the current model by default, and an environment override wins', async () => {
    modelSays('{"intent":"help"}')
    await call()
    expect(JSON.parse((upstream.mock.calls[0]![1] as { body: string }).body).model).toBe('claude-sonnet-5-5')

    vi.stubEnv('NL_PANEL_MODEL', 'some-other-model')
    modelSays('{"intent":"help"}')
    await call()
    expect(JSON.parse((upstream.mock.calls[1]![1] as { body: string }).body).model).toBe('some-other-model')
  })

  it('bounds the upstream call with a timeout', async () => {
    modelSays('{"intent":"help"}')
    await call()
    expect((upstream.mock.calls[0]![1] as { signal?: AbortSignal }).signal).toBeInstanceOf(AbortSignal)
  })

  describe('with an OpenRouter key', () => {
    beforeEach(() => {
      vi.stubEnv('ANTHROPIC_API_KEY', '')
      vi.stubEnv('OPENROUTER_API_KEY', 'or-test-key')
    })

    const openRouterSays = (text: string) =>
      upstream.mockResolvedValueOnce(new Response(JSON.stringify({ choices: [{ message: { content: text } }] }), { status: 200 }))

    it('calls OpenRouter with the free router and a bearer key, and returns the trimmed draft', async () => {
      openRouterSays('{"intent":"create","viz":"gauge","stream":"battery","field":"soc_pct","junk":"x"}')

      const res = await call()

      expect(res.status).toBe(200)
      expect(await res.json()).toEqual({ intent: 'create', viz: 'gauge', stream: 'battery', field: 'soc_pct' })
      const [url, init] = upstream.mock.calls[0]! as [string, { headers: Record<string, string>; body: string }]
      expect(url).toBe('https://openrouter.ai/api/v1/chat/completions')
      expect(init.headers.authorization).toBe('Bearer or-test-key')
      expect(JSON.parse(init.body).model).toBe('openrouter/free')
    })

    it('still shows the model the server-built catalog', async () => {
      openRouterSays('{"intent":"help"}')
      await call({ body: { ...said('soc'), catalog: [{ stream: 'attacker-stream' }] } })

      const sent = JSON.parse((upstream.mock.calls[0]![1] as { body: string }).body)
      expect(sent.messages[0].content).toContain('"key":"soc_pct"')
      expect(JSON.stringify(sent)).not.toContain('attacker-stream')
    })

    it('copes with a free model that wraps its JSON in chatter', async () => {
      openRouterSays('Sure thing!\n```json\n{"intent":"create","viz":"table","stream":"battery","field":"soc_pct"}\n```')
      expect(await (await call()).json()).toMatchObject({ viz: 'table' })
    })

    // Regression: `openrouter/free` can route to a reasoning model that spends a
    // small token allowance thinking and returns an EMPTY reply. That used to be
    // a 502 on the first try; it now gets more room and one retry.
    it('gives a reasoning model enough room to think and still answer', async () => {
      openRouterSays('{"intent":"help"}')
      await call()
      expect(JSON.parse((upstream.mock.calls[0]![1] as { body: string }).body).max_tokens).toBeGreaterThanOrEqual(1000)
    })

    // Regression, seen live: for a slow free model OpenRouter answers 200 but sends
    // keep-alive comment lines before the JSON, so a plain .json() threw and every
    // such call was a 502 ("upstream failed") even though the model had answered.
    it('reads a reply that OpenRouter prefixes with keep-alive comment lines', async () => {
      const json = JSON.stringify({ choices: [{ message: { content: '{"intent":"create","viz":"gauge","stream":"battery","field":"soc_pct"}' } }] })
      upstream.mockResolvedValueOnce(new Response(`: OPENROUTER PROCESSING\n\n: OPENROUTER PROCESSING\n\n${json}`, { status: 200 }))

      const res = await call()

      expect(res.status).toBe(200)
      expect(await res.json()).toMatchObject({ viz: 'gauge' })
      expect(upstream).toHaveBeenCalledTimes(1)
    })

    it('retries once when a free model is busy (429), and returns the second try', async () => {
      upstream.mockResolvedValueOnce(new Response('busy', { status: 429 }))
      openRouterSays('{"intent":"create","viz":"gauge","stream":"battery","field":"soc_pct"}')

      const res = await call()

      expect(res.status).toBe(200)
      expect(await res.json()).toMatchObject({ viz: 'gauge' })
      expect(upstream).toHaveBeenCalledTimes(2)
    })

    it('retries once when the reply is empty, and returns the second try', async () => {
      openRouterSays('')
      openRouterSays('{"intent":"create","viz":"table","stream":"battery","field":"soc_pct"}')

      const res = await call()

      expect(res.status).toBe(200)
      expect(await res.json()).toMatchObject({ viz: 'table' })
      expect(upstream).toHaveBeenCalledTimes(2)
    })

    it('does not retry a call that can never succeed (a retired model, a bad key)', async () => {
      alwaysAnswers(() => new Response('gone', { status: 404 }))
      expect((await call()).status).toBe(502)
      expect(upstream).toHaveBeenCalledTimes(1)
    })

    it('gives up after two attempts, however busy it is', async () => {
      alwaysAnswers(() => new Response('busy', { status: 429 }))
      expect((await call()).status).toBe(502)
      expect(upstream).toHaveBeenCalledTimes(2)
    })

    // Free models are often busy (429) or retired (404): that must read as a
    // plain failure, which the client answers by using its local grammar.
    it.each([[429], [404], [500]])('answers 502, without leaking the upstream body, when OpenRouter says %i', async (status) => {
      alwaysAnswers(() => new Response('provider said: key or-test-key is rate limited', { status }))
      const res = await call()
      expect(res.status).toBe(502)
      expect(await res.text()).not.toContain('or-test-key')
    })

    it('logs why a call failed (provider and status only), so a 502 can be explained', async () => {
      const log = vi.spyOn(console, 'error').mockImplementation(() => {})
      alwaysAnswers(() => new Response('secret body or-test-key', { status: 404 }))

      await call({ body: said('my private prompt') })

      const line = String(log.mock.calls[0]![0])
      expect(line).toContain('openrouter answered 404')
      expect(line).not.toContain('or-test-key')
      expect(line).not.toContain('secret body')
      expect(line).not.toContain('my private prompt')
      log.mockRestore()
    })

    it('logs that a reply was unusable on each attempt, and none of its words, which can repeat the message', async () => {
      const log = vi.spyOn(console, 'error').mockImplementation(() => {})
      alwaysAnswers(() => new Response(JSON.stringify({ choices: [{ message: { content: 'You said: my private prompt' } }] }), { status: 200 }))

      await call({ body: said('my private prompt') })

      // One per attempt, then the failure the reply refers to.
      expect(log).toHaveBeenCalledTimes(3)
      expect(String(log.mock.calls[0]![0])).toContain('no known intent')
      expect(String(log.mock.calls[1]![0])).toContain('attempt 2')
      expect(JSON.stringify(log.mock.calls)).not.toContain('private')
      log.mockRestore()
    })

    it('answers 502 when every reply is only thoughts and no text', async () => {
      alwaysAnswers(() => new Response(JSON.stringify({ choices: [{ message: { content: null } }] }), { status: 200 }))
      expect((await call()).status).toBe(502)
    })

    it('uses OpenRouter, not Anthropic, when both keys exist', async () => {
      vi.stubEnv('ANTHROPIC_API_KEY', 'an-test-key')
      openRouterSays('{"intent":"help"}')
      await call()
      expect(upstream.mock.calls[0]![0]).toContain('openrouter.ai')
    })
  })

  it('refuses anything but GET and POST', async () => {
    const res = await call({ method: 'PUT' })
    expect(res.status).toBe(405)
    expect(res.headers.get('allow')).toBe('GET, POST')
  })

  it('says on GET whether a model is set up, not which, and without calling it', async () => {
    const res = await call({ method: 'GET', origin: null })
    expect(res.status).toBe(200)
    expect(await res.json()).toEqual({ configured: true })
    vi.stubEnv('ANTHROPIC_API_KEY', '')
    expect((await call({ method: 'GET', origin: null })).status).toBe(503)
    expect(upstream).not.toHaveBeenCalled()
  })

  // The browser takes these out already. Someone calling the endpoint directly
  // could still put them in, and the model service must not get them.
  it('passes on only what the contract names, with device ids taken out', async () => {
    modelSays('{"intent":"help"}')
    const body = { ...said('is ZYPP-DEL-0042 hot?'), readings: [61.37], panels: ['ZYPP-DEL-0042 speed'], scope: { ...said('').scope, deviceId: 'ZYPP-DEL-0042' } }
    expect((await call({ body })).status).toBe(200)
    const sent = JSON.parse((upstream.mock.calls[0]![1] as { body: string }).body)
    expect(JSON.stringify(sent.messages)).not.toMatch(/0042|61\.37|readings|deviceId/)
    expect(sent.messages).toHaveLength(1)
    expect(JSON.parse(sent.messages[0].content).messages).toEqual([{ role: 'user', text: 'is [a device] hot?' }])
  })

  it('answers 503 when no key is configured, so the client falls back to its local grammar', async () => {
    vi.stubEnv('ANTHROPIC_API_KEY', '')
    const res = await call()
    expect(res.status).toBe(503)
    expect(await res.json()).toMatchObject({ code: 'not_configured' })
    expect(upstream).not.toHaveBeenCalled()
  })

  it.each([
    ['another site', 'https://evil.example'],
    ['a look-alike host', `https://${HOST}.evil.example`],
    ['no Origin', null],
  ])('refuses a call from %s, and never reaches the model', async (_name, origin) => {
    const res = await call({ origin })
    expect(res.status).toBe(403)
    expect(upstream).not.toHaveBeenCalled()
  })

  it('refuses an oversized request, by its declared size or its real size', async () => {
    expect((await call({ headers: { 'content-length': '999999' } })).status).toBe(413)
    expect((await call({ body: { ...said('x'), pad: 'y'.repeat(17_000) } })).status).toBe(413)
    expect(upstream).not.toHaveBeenCalled()
  })

  it.each([['not json'], ['{"prompt":"x"}'], ['[]'], [JSON.stringify(said(' '))]])('answers 400 for the body %j, without a model call', async (raw) => {
    expect((await call({ raw })).status).toBe(400)
    expect(upstream).not.toHaveBeenCalled()
  })

  it('rate-limits a caller, with Retry-After, and stops calling the model', async () => {
    for (let i = 0; i < 20; i++) {
      modelSays('{"intent":"help"}')
      expect((await call({ headers: { 'x-forwarded-for': '9.9.9.9' } })).status).toBe(200)
    }
    const res = await call({ headers: { 'x-forwarded-for': '9.9.9.9' } })

    expect(res.status).toBe(429)
    expect(Number(res.headers.get('retry-after'))).toBeGreaterThan(0)
    expect(upstream).toHaveBeenCalledTimes(20)
  })

  it('answers 504, and does not retry, when the model does not answer in time', async () => {
    upstream.mockRejectedValue(new DOMException('timed out', 'TimeoutError'))
    expect((await call()).status).toBe(504)
    // A timeout has already cost the full wait; a second one would double it.
    expect(upstream).toHaveBeenCalledTimes(1)
  })

  // Regression: the browser read any 503 as "no model" and stopped asking until reload.
  it('does not say "not configured" when only the catalog is missing', async () => {
    vi.resetModules()
    handler = (await import('./assistant')).default
    const res = await call()
    expect(res.status).toBe(503)
    expect(await res.json()).toMatchObject({ code: 'unavailable', ref: expect.stringMatching(/^[0-9a-f]{8}$/) })
    expect(upstream).not.toHaveBeenCalled()
  })

  it('answers 502 when the model service keeps failing, after one retry', async () => {
    alwaysAnswers(() => new Response('boom', { status: 500 }))
    expect((await call()).status).toBe(502)
    expect(upstream).toHaveBeenCalledTimes(2)
  })

  it('answers 502 for a reply that is not JSON, or holds no known intent', async () => {
    alwaysAnswers(() => new Response('<html>', { status: 200 }))
    expect((await call()).status).toBe(502)

    upstream.mockReset()
    alwaysAnswers(() => new Response(JSON.stringify({ content: [{ type: 'text', text: 'I am sorry, I cannot help with that.' }] }), { status: 200 }))
    const res = await call()
    expect(res.status).toBe(502)
    expect(await res.json()).toMatchObject({ error: 'unparseable model output', code: 'upstream' })
  })

  it('never puts the key or upstream details in a response', async () => {
    upstream.mockResolvedValueOnce(new Response('upstream said: key test-key invalid', { status: 401 }))
    const text = await (await call()).text()
    expect(text).not.toContain('test-key')
    expect(text).not.toContain('upstream said')
  })
})
