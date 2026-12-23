/**
 * The rules that keep /api/nl-panel from being a free, unbounded door to a paid
 * model: who may call it, how big and what shape the request may be, what the
 * model is told, how often it can be called, and what may come back.
 */

import { describe, expect, it } from 'vitest'
import { panelSpecSchema } from '../../src/features/dashboards/domain/panelSpec'
import { VIZ_IDS } from '../../src/shared/charts/vizIds'
import { STREAMS } from '../../src/shared/catalog/streams'
import { RANGES } from '../../src/shared/time'
import {
  AGGREGATIONS,
  GROUPINGS,
  MAX_BODY_BYTES,
  MAX_PROMPT_CHARS,
  RateLimiter,
  buildCatalog,
  buildSystemPrompt,
  isSameOrigin,
  parseBody,
  sanitizeDraft,
  COHORTS,
} from './nlPanel'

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
  it('accepts a JSON object with a prompt, trimmed', () => {
    expect(parseBody(JSON.stringify({ prompt: '  pack temperature  ', context: { fleetId: 'x' } }))).toEqual({
      ok: true,
      prompt: 'pack temperature',
    })
  })

  it('caps the prompt length', () => {
    const out = parseBody(JSON.stringify({ prompt: 'a'.repeat(MAX_PROMPT_CHARS + 500) }))
    expect(out.ok && out.prompt.length).toBe(MAX_PROMPT_CHARS)
  })

  it('refuses an oversized body before parsing it', () => {
    expect(parseBody(JSON.stringify({ prompt: 'x', pad: 'y'.repeat(MAX_BODY_BYTES) }))).toEqual({
      ok: false,
      status: 413,
      error: 'request too large',
    })
  })

  it.each(['', 'not json', '{"prompt":', 'null', '[]', '"text"', '7', '{}', '{"prompt":""}', '{"prompt":"   "}', '{"prompt":42}', '{"prompt":["a"]}'])(
    'refuses %j as a bad request, without throwing',
    (text) => {
      const out = parseBody(text)
      expect(out.ok).toBe(false)
      if (!out.ok) expect(out.status).toBe(400)
    },
  )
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

describe('sanitizeDraft', () => {
  it('passes a clean draft through', () => {
    expect(
      sanitizeDraft('{"title":"Pack temp","viz":"timeseries","stream":"battery","field":"cell_temp_max_c","aggregation":"max","groupBy":null,"range":"6h"}'),
    ).toEqual({ title: 'Pack temp', viz: 'timeseries', stream: 'battery', field: 'cell_temp_max_c', aggregation: 'max', groupBy: null, range: '6h' })
  })

  it('strips code fences the model was told not to add', () => {
    expect(sanitizeDraft('```json\n{"viz":"stat"}\n```')).toEqual({ viz: 'stat' })
  })

  // Free and small models often ignore "no prose, no fences".
  it('finds the JSON inside a reply that wraps it in prose or a fence', () => {
    expect(sanitizeDraft('Sure! Here is the panel:\n```json\n{"viz":"gauge","field":"soc_pct"}\n```\nHope that helps.')).toEqual({ viz: 'gauge', field: 'soc_pct' })
    expect(sanitizeDraft('The answer is {"viz":"stat"} as requested.')).toEqual({ viz: 'stat' })
  })

  it('still returns null when there is no usable JSON object anywhere in the reply', () => {
    expect(sanitizeDraft('I cannot help with that {sorry')).toBeNull()
    expect(sanitizeDraft('{"viz": }')).toBeNull()
  })

  it('drops every key a draft is not allowed to have', () => {
    const out = sanitizeDraft('{"viz":"stat","thresholds":[1,2],"data":[9,9],"__proto__":{"x":1},"html":"<img src=x>"}')
    expect(out).toEqual({ viz: 'stat' })
  })

  it('caps string lengths and ignores non-string values', () => {
    const out = sanitizeDraft(JSON.stringify({ title: 't'.repeat(500), viz: 7, stream: { a: 1 }, field: 'ok' }))
    expect((out!.title as string).length).toBe(80)
    expect(out).not.toHaveProperty('viz')
    expect(out).not.toHaveProperty('stream')
    expect(out!.field).toBe('ok')
  })

  it('keeps a clarifying question, with only complete options, at most six', () => {
    const options = Array.from({ length: 9 }, (_, i) => ({ label: `L${i}`, stream: 's', field: 'f', extra: 'no' }))
    options.push({ label: 'incomplete' } as never)
    const out = sanitizeDraft(JSON.stringify({ clarify: { question: 'Which one?', options } }))
    const clarify = out!.clarify as { question: string; options: Record<string, unknown>[] }
    expect(clarify.question).toBe('Which one?')
    expect(clarify.options).toHaveLength(6)
    expect(clarify.options[0]).toEqual({ label: 'L0', stream: 's', field: 'f' })
  })

  it.each(['', 'sorry, I cannot', '[]', '[{"viz":"stat"}]', 'null', '7', '{}', '{"unknown":1}'])('returns null for %j', (text) => {
    expect(sanitizeDraft(text)).toBeNull()
  })
})

describe('cohort in the draft', () => {
  it('tells the model the rollout cohorts it may name, generated from one list', () => {
    expect(buildSystemPrompt()).toContain(`cohort      one of: ${COHORTS.join(', ')}`)
  })

  it('keeps the cohort list in step with the panel schema', () => {
    expect([...COHORTS]).toEqual(panelSpecSchema.shape.query.shape.cohort.unwrap().unwrap().options)
  })

  it('passes the model\'s cohort through, untouched and short, for the client to validate', () => {
    // Regression: the sanitizer kept only a fixed set of keys, so a cohort the
    // model returned never reached the client at all.
    expect(sanitizeDraft('{"stream":"action_status","field":"failed","cohort":"cohort b"}')).toMatchObject({ cohort: 'cohort b' })
    expect(sanitizeDraft('{"stream":"action_status","field":"failed","cohort":null}')).toMatchObject({ cohort: null })
    expect((sanitizeDraft(`{"stream":"s","cohort":"${'x'.repeat(500)}"}`)!.cohort as string).length).toBe(20)
  })
})
