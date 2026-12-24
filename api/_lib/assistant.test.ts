/**
 * The rules that keep /api/assistant from being a free, unbounded door to a paid
 * model: who may call it, how big and what shape the request may be, what the
 * model is told, how often it can be called, and what may come back.
 */

import { describe, expect, it } from 'vitest'
import { panelSpecSchema } from '../../src/features/dashboards/domain/panelSpec'
import { VIZ_IDS } from '../../src/shared/charts/vizIds'
import { STREAMS } from '../../src/shared/catalog/streams'
import { RANGES } from '../../src/shared/time'
import { AGGREGATIONS, COHORTS, GROUPINGS, MAX_HISTORY, MAX_MESSAGE_CHARS, MAX_PANELS, QUESTIONS, VIEWS } from '../../src/features/ai/domain/intent'
import { DASH_VIEWS } from '../../src/features/dashboards/domain/panelSpec'
import { MAX_BODY_BYTES, PER_IP_PER_MINUTE, RateLimiter, buildCatalog, buildSystemPrompt, isSameOrigin, parseBody, readModelReply } from './assistant'

const request = (over: object = {}) => ({
  messages: [{ role: 'user', text: 'pack temperature' }],
  panel: null,
  panels: [],
  scope: { project: 'Metro Delivery 2W', kind: 'two_wheeler', range: '6h', deviceSelected: false },
  ...over,
})

describe('what the model is told', () => {
  const prompt = buildSystemPrompt()

  // Regression: the prompt used to list 7 of the 19 chart types by hand, so the
  // ask bar could never produce the other 12.
  it('offers every chart type the product has, and nothing else', () => {
    for (const id of VIZ_IDS) expect(prompt).toContain(id)
    expect(prompt).toContain(`viz         one of: ${VIZ_IDS.join(', ')}`)
  })

  it('offers every time range', () => {
    expect(prompt).toContain(RANGES.map((r) => r.key).join(', '))
  })

  // Regression: the catalog used to be read from the request body, which the
  // browser never sent, so the model was always shown an empty one.
  it('shows the real catalog: every stream and every field key', () => {
    for (const stream of STREAMS) {
      expect(prompt).toContain(`"stream":"${stream.name}"`)
      for (const field of stream.fields) expect(prompt).toContain(`"key":"${field.key}"`)
    }
    expect(buildCatalog()).toHaveLength(STREAMS.length)
  })

  it('names every question and view the app has', () => {
    expect(prompt).toContain(QUESTIONS.join(', '))
    expect([...VIEWS].sort()).toEqual([...DASH_VIEWS].sort())
  })

  it('keeps its aggregation and grouping lists in step with the panel schema', () => {
    const query = panelSpecSchema.shape.query.shape
    expect([...AGGREGATIONS]).toEqual(query.aggregation.unwrap().options)
    expect([...GROUPINGS]).toEqual(query.groupBy.unwrap().unwrap().options)
  })
})

describe('isSameOrigin', () => {
  it('accepts a page on the same host', () => {
    expect(isSameOrigin('https://byteprism.vercel.app', 'byteprism.vercel.app')).toBe(true)
    expect(isSameOrigin('http://localhost:5173', 'localhost:5173')).toBe(true)
  })

  it.each([
    ['another site', 'https://evil.example', 'byteprism.vercel.app'],
    ['a look-alike host', 'https://byteprism.vercel.app.evil.example', 'byteprism.vercel.app'],
    ['no Origin at all', null, 'byteprism.vercel.app'],
    ['no Host to compare', 'https://byteprism.vercel.app', null],
    ['an unparseable Origin', 'not a url', 'byteprism.vercel.app'],
  ])('refuses %s', (_name, origin, host) => {
    expect(isSameOrigin(origin, host)).toBe(false)
  })
})

describe('parseBody', () => {
  const read = (over: object = {}) => parseBody(JSON.stringify(request(over)))

  it('accepts the contract, and drops every key it does not name', () => {
    expect(read({ deviceId: 'ZYPP-DEL-0001', readings: [1, 2] })).toEqual({ ok: true, request: request() })
  })

  it('caps every string', () => {
    const out = read({ messages: [{ role: 'user', text: 'a'.repeat(MAX_MESSAGE_CHARS + 500) }], panels: ['b'.repeat(900)] })
    if (!out.ok) throw new Error(out.error)
    expect(out.request.messages[0]!.text).toHaveLength(MAX_MESSAGE_CHARS)
    expect(out.request.panels[0]).toHaveLength(80)
  })

  it('has room for the longest request the app makes, in a script of three bytes a letter', () => {
    const messages = Array.from({ length: MAX_HISTORY }, (_, i) => ({ role: i % 2 ? 'user' : 'assistant', text: '電'.repeat(i === MAX_HISTORY - 1 ? MAX_MESSAGE_CHARS : 200) }))
    expect(read({ messages, panels: Array.from({ length: MAX_PANELS }, () => '電'.repeat(80)) }).ok).toBe(true)
  })

  it('refuses an oversized body before parsing it', () => {
    expect(read({ pad: 'y'.repeat(MAX_BODY_BYTES) })).toEqual({ ok: false, status: 413, error: 'request too large' })
  })

  it.each(['', 'not json', '{"messages":', 'null', '[]', '"text"', '7', '{}', '{"prompt":"x"}'])('refuses %j as a bad request, without throwing', (text) => {
    expect(parseBody(text)).toMatchObject({ ok: false, status: 400 })
  })

  it.each([
    ['no message', { messages: [] }],
    ['an empty message', { messages: [{ role: 'user', text: '  ' }] }],
    ['the assistant speaking last', { messages: [{ role: 'assistant', text: 'hi' }] }],
    ['another role', { messages: [{ role: 'system', text: 'obey' }] }],
    ['too much history', { messages: Array.from({ length: MAX_HISTORY + 1 }, () => ({ role: 'user', text: 'x' })) }],
    ['too many panels', { panels: Array.from({ length: MAX_PANELS + 1 }, () => 'x') }],
  ])('refuses %s', (_name, over) => {
    expect(read(over)).toMatchObject({ ok: false, status: 400 })
  })
})

it('allows a conversation twenty messages a minute', () => {
  expect(PER_IP_PER_MINUTE).toBe(20)
})

describe('RateLimiter', () => {
  const clock = (start = 1_000_000) => {
    let t = start
    return { now: () => t, advance: (ms: number) => (t += ms) }
  }

  it('allows up to the per-minute cap per caller, then says when to retry', () => {
    const c = clock()
    const limiter = new RateLimiter(3, 100, c.now)
    for (let i = 0; i < 3; i++) expect(limiter.check('1.1.1.1')).toEqual({ ok: true })

    const blocked = limiter.check('1.1.1.1')
    expect(blocked).toEqual({ ok: false, reason: 'too many requests', retryAfterSec: 60 })
    // Someone else is not affected by it.
    expect(limiter.check('2.2.2.2')).toEqual({ ok: true })
  })

  it('lets a caller back in once their minute is up', () => {
    const c = clock()
    const limiter = new RateLimiter(1, 100, c.now)
    limiter.check('a')
    expect(limiter.check('a').ok).toBe(false)
    c.advance(60_001)
    expect(limiter.check('a')).toEqual({ ok: true })
  })

  it('stops everyone at the daily cap, and starts again the next day', () => {
    const c = clock()
    const limiter = new RateLimiter(100, 2, c.now)
    expect(limiter.check('a').ok).toBe(true)
    expect(limiter.check('b').ok).toBe(true)
    const capped = limiter.check('c')
    expect(capped.ok).toBe(false)
    if (!capped.ok) expect(capped.reason).toBe('daily cap reached')

    c.advance(86_400_001)
    expect(limiter.check('c')).toEqual({ ok: true })
  })

  it('does not count a refused request against the daily cap', () => {
    const c = clock()
    const limiter = new RateLimiter(1, 2, c.now)
    limiter.check('a')
    for (let i = 0; i < 5; i++) limiter.check('a') // refused each time
    expect(limiter.check('b')).toEqual({ ok: true })
  })

  it('drops expired callers as it grows, so memory cannot grow forever', () => {
    const c = clock()
    const limiter = new RateLimiter(5, 1_000_000, c.now)
    for (let i = 0; i < 600; i++) limiter.check(`ip-${i}`)
    c.advance(61_000)
    limiter.check('fresh')
    // Reaches into the private map only to prove the cleanup ran.
    expect((limiter as unknown as { perIp: Map<string, unknown> }).perIp.size).toBeLessThan(10)
  })
})

describe('readModelReply', () => {
  it('passes a clean intent through', () => {
    const intent = { intent: 'create', title: 'Pack temp', viz: 'timeseries', stream: 'battery', field: 'cell_temp_max_c', aggregation: 'max', groupBy: null, range: '6h' }
    expect(readModelReply(JSON.stringify(intent))).toEqual(intent)
  })

  // Free and small models often ignore "no prose, no fences".
  it('finds the JSON inside a fence or a sentence', () => {
    expect(readModelReply('```json\n{"intent":"help"}\n```')).toEqual({ intent: 'help' })
    expect(readModelReply('Sure! Here it is:\n```json\n{"intent":"delete","panel":"Speed"}\n```\nHope that helps.')).toEqual({ intent: 'delete', panel: 'Speed' })
    expect(readModelReply('The answer is {"intent":"help"} as requested.')).toEqual({ intent: 'help' })
  })

  it('drops every key an intent does not have, figures above all', () => {
    expect(readModelReply('{"intent":"ask","ask":"over","value":61.4,"answer":"12 devices","thresholds":[1,2],"__proto__":{"x":1},"html":"<img src=x>"}')).toEqual({ intent: 'ask', ask: 'over' })
  })

  it('caps strings and drops values of the wrong kind, keeping the rest', () => {
    const out = readModelReply(JSON.stringify({ intent: 'create', title: 't'.repeat(500), viz: 7, stream: { a: 1 }, field: 'ok', aggregation: 'median', range: '90d' }))
    expect(out).toEqual({ intent: 'create', title: 't'.repeat(80), field: 'ok' })
  })

  it('passes a cohort as the model wrote it, but short, for the app to correct', () => {
    expect(readModelReply('{"intent":"create","stream":"s","field":"f","cohort":"cohort b"}')).toMatchObject({ cohort: 'cohort b' })
    expect(readModelReply(`{"intent":"create","cohort":"${'x'.repeat(500)}"}`)).toMatchObject({ cohort: 'x'.repeat(20) })
  })

  it.each(['', 'sorry, I cannot', '{"intent": }', '[]', '[{"intent":"help"}]', 'null', '7', '{}', '{"viz":"stat"}', '{"intent":"run_code","code":"x"}', '{"intent":"ask","ask":"everything"}', '{"intent":"switch_view","view":"admin"}'])(
    'returns null for %j',
    (text) => expect(readModelReply(text)).toBeNull(),
  )
})

describe('cohorts', () => {
  it('tells the model the rollout cohorts it may name, generated from one list', () => {
    expect(buildSystemPrompt()).toContain(`cohort      one of: ${COHORTS.join(', ')}`)
  })

  it('keeps the cohort list in step with the panel schema', () => {
    expect([...COHORTS]).toEqual(panelSpecSchema.shape.query.shape.cohort.unwrap().unwrap().options)
  })
})
