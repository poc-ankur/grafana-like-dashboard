/**
 * Which model service the endpoint uses, what it sends it, and how it reads the
 * reply. OpenRouter (free models) and Anthropic have different shapes; the
 * handler must not care which one answered.
 */

import { describe, expect, it } from 'vitest'
import { DEFAULT_MODEL } from './assistant'
import {
  ANTHROPIC_URL,
  DEFAULT_OPENROUTER_MODEL,
  OPENROUTER_MAX_TOKENS,
  OPENROUTER_URL,
  buildUpstreamRequest,
  extractText,
  parseReplyBody,
  resolveUpstream,
} from './providers'

describe('resolveUpstream', () => {
  it('uses OpenRouter, with its free router, when only that key is set', () => {
    expect(resolveUpstream({ OPENROUTER_API_KEY: 'or-key' })).toEqual({ provider: 'openrouter', key: 'or-key', model: DEFAULT_OPENROUTER_MODEL })
    expect(DEFAULT_OPENROUTER_MODEL).toBe('openrouter/free')
  })

  it('uses Anthropic, with its default model, when only that key is set', () => {
    expect(resolveUpstream({ ANTHROPIC_API_KEY: 'an-key' })).toEqual({ provider: 'anthropic', key: 'an-key', model: DEFAULT_MODEL })
  })

  it('prefers OpenRouter when both keys are set, since it can be free', () => {
    expect(resolveUpstream({ OPENROUTER_API_KEY: 'or', ANTHROPIC_API_KEY: 'an' })?.provider).toBe('openrouter')
  })

  it('lets NL_PANEL_PROVIDER pick one explicitly', () => {
    expect(resolveUpstream({ OPENROUTER_API_KEY: 'or', ANTHROPIC_API_KEY: 'an', NL_PANEL_PROVIDER: 'Anthropic' })?.provider).toBe('anthropic')
  })

  it('does not use a provider that was asked for but has no key, nor silently switch', () => {
    expect(resolveUpstream({ ANTHROPIC_API_KEY: 'an', NL_PANEL_PROVIDER: 'openrouter' })).toBeNull()
  })

  it('ignores an unknown NL_PANEL_PROVIDER and falls back to whichever key exists', () => {
    expect(resolveUpstream({ ANTHROPIC_API_KEY: 'an', NL_PANEL_PROVIDER: 'nonsense' })?.provider).toBe('anthropic')
  })

  it('takes the model from NL_PANEL_MODEL, trimmed', () => {
    expect(resolveUpstream({ OPENROUTER_API_KEY: 'or', NL_PANEL_MODEL: '  google/gemma-4-31b-it:free ' })?.model).toBe('google/gemma-4-31b-it:free')
  })

  it.each([undefined, {}, { OPENROUTER_API_KEY: '', ANTHROPIC_API_KEY: '   ' }])('has no upstream for %j, so the app falls back to its local grammar', (env) => {
    expect(resolveUpstream(env)).toBeNull()
  })
})

describe('buildUpstreamRequest', () => {
  it('sends OpenRouter a chat-completions call with a bearer key, the system prompt and the request', () => {
    const out = buildUpstreamRequest({ provider: 'openrouter', key: 'or-key', model: 'openrouter/free' }, 'SYSTEM TEXT', 'pack temperature')
    const body = JSON.parse(out.body)

    expect(out.url).toBe(OPENROUTER_URL)
    expect(out.headers.authorization).toBe('Bearer or-key')
    expect(body).toMatchObject({ model: 'openrouter/free', max_tokens: OPENROUTER_MAX_TOKENS, temperature: 0 })
    expect(body.messages).toEqual([
      { role: 'system', content: 'SYSTEM TEXT' },
      { role: 'user', content: 'pack temperature' },
    ])
  })

  it('sends Anthropic its own shape: x-api-key, version header, top-level system', () => {
    const out = buildUpstreamRequest({ provider: 'anthropic', key: 'an-key', model: 'claude-sonnet-5-5' }, 'SYSTEM TEXT', 'soc')
    const body = JSON.parse(out.body)

    expect(out.url).toBe(ANTHROPIC_URL)
    expect(out.headers['x-api-key']).toBe('an-key')
    expect(out.headers['anthropic-version']).toBeDefined()
    expect(out.headers.authorization).toBeUndefined()
    expect(body.system).toBe('SYSTEM TEXT')
    expect(body).not.toHaveProperty('temperature')
    expect(body.messages).toEqual([{ role: 'user', content: 'soc' }])
  })

  // These think by default, and thinking counts against max_tokens: at 500 a
  // model could spend it all and answer with nothing.
  it('asks an Anthropic model for little thought, with room for it, and only where that setting exists', () => {
    const body = (model: string) => JSON.parse(buildUpstreamRequest({ provider: 'anthropic', key: 'k', model }, 'S', 'u').body)
    for (const model of ['claude-sonnet-5-5', 'claude-sonnet-5-6', 'claude-opus-5-6', 'claude-haiku-5-5', 'claude-sonnet-4-6']) {
      expect(body(model).output_config, model).toEqual({ effort: 'low' })
      expect(body(model).max_tokens).toBeGreaterThanOrEqual(2000)
    }
    for (const model of ['claude-haiku-4-5', 'claude-sonnet-4-5', 'claude-3-5-haiku-latest']) expect(body(model), model).not.toHaveProperty('output_config')
  })

  // The model service is an outside party: it gets the prompt and the catalog,
  // and nothing that names the app, its owner or where it is hosted.
  it('puts nothing about the app or its owner in the request, for either provider', () => {
    for (const provider of ['openrouter', 'anthropic'] as const) {
      const out = buildUpstreamRequest({ provider, key: 'k', model: 'm' }, 'SYSTEM', 'prompt')
      const everything = JSON.stringify(out).toLowerCase()
      for (const leak of ['referer', 'x-title', 'byteprism', 'bytebeam', 'vercel', 'localhost']) expect(everything).not.toContain(leak)
    }
  })
})

describe('extractText', () => {
  it('reads the OpenRouter reply', () => {
    expect(extractText('openrouter', { choices: [{ message: { content: '{"viz":"stat"}' } }] })).toBe('{"viz":"stat"}')
  })

  it('reads the Anthropic reply', () => {
    expect(extractText('anthropic', { content: [{ type: 'text', text: '{"viz":"stat"}' }] })).toBe('{"viz":"stat"}')
  })

  it.each([
    ['openrouter', null],
    ['openrouter', {}],
    ['openrouter', { choices: [] }],
    ['openrouter', { choices: [{ message: { content: null } }] }],
    ['openrouter', { choices: [{ message: { content: 42 } }] }],
    ['anthropic', { content: [{ type: 'tool_use' }] }],
    ['anthropic', { content: 'nope' }],
    ['anthropic', 'text'],
  ] as const)('gives an empty string, without throwing, for a %s reply of %j', (provider, data) => {
    expect(extractText(provider, data)).toBe('')
  })
})

it('takes nothing from a reply the model refused to give', () => {
  expect(extractText('anthropic', { stop_reason: 'refusal', content: [{ type: 'text', text: '{"intent":"help"}' }] })).toBe('')
})

describe('parseReplyBody', () => {
  it('parses a plain JSON body', () => {
    expect(parseReplyBody('{"a":1}')).toEqual({ a: 1 })
  })

  it('skips the keep-alive comment lines OpenRouter sends ahead of the body', () => {
    expect(parseReplyBody(': OPENROUTER PROCESSING\n\n: OPENROUTER PROCESSING\n\n{"a":1}')).toEqual({ a: 1 })
  })

  it('keeps a multi-line JSON body intact', () => {
    expect(parseReplyBody(': keep-alive\n{\n  "a": 1,\n  "b": [2, 3]\n}')).toEqual({ a: 1, b: [2, 3] })
  })

  it.each(['', ': only comments\n\n', '<html>nope</html>', '{"truncated":'])('throws, like JSON.parse, for %j', (raw) => {
    expect(() => parseReplyBody(raw)).toThrow()
  })
})
