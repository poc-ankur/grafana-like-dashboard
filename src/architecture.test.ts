/// <reference types="node" />
/**
 * CLAUDE.md's architecture rules, checked against the source on every test run.
 *
 * The rules were being broken without anyone noticing (13 places reached into
 * another feature's data or domain, and three components subscribed to a whole
 * store), because a rule nothing checks is a suggestion. Each rule below is one
 * the document states; none is invented here.
 */

import { readdirSync, readFileSync, statSync } from 'node:fs'
import { dirname, join, relative, resolve, sep } from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'

const SRC = fileURLToPath(new URL('./', import.meta.url))

function walk(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const full = join(dir, name)
    return statSync(full).isDirectory() ? walk(full) : [full]
  })
}

const sources = walk(SRC)
  .filter((f) => /\.(ts|tsx)$/.test(f) && !/\.test\.tsx?$/.test(f) && !f.endsWith('.d.ts'))
  .map((file) => ({ file, rel: relative(SRC, file).split(sep).join('/'), text: readFileSync(file, 'utf8') }))

/** Code with comments removed, so a rule is not tripped by prose that mentions it.
 *  A // only starts a comment after whitespace, so URLs in strings survive. */
const code = (text: string) => text.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|\s)\/\/.*$/gm, '$1')

/** Relative import specifiers, resolved to a path under src (no extension). */
function relativeImports(file: string, text: string): string[] {
  const specs = [...text.matchAll(/(?:from\s+|import\(\s*)['"](\.[^'"]*)['"]/g)].map((m) => m[1]!)
  return specs.map((s) => relative(SRC, resolve(dirname(file), s)).split(sep).join('/'))
}

describe('architecture rules (CLAUDE.md section 3)', () => {
  it('shared/ never imports from features/', () => {
    const offenders = sources
      .filter((s) => s.rel.startsWith('shared/'))
      .flatMap((s) => relativeImports(s.file, s.text).filter((t) => t.startsWith('features/')).map((t) => `${s.rel} -> ${t}`))
    expect(offenders).toEqual([])
  })

  // PanelSpec is the one contract (CLAUDE.md 2.2): the editor, storage, query
  // layer and AI layer all read it, so it is the one thing shared by import.
  it("a feature never imports another feature's data/ or domain/ (PanelSpec, the named contract, excepted)", () => {
    const CONTRACT = 'features/dashboards/domain/panelSpec'
    const offenders: string[] = []
    for (const s of sources.filter((x) => x.rel.startsWith('features/'))) {
      const own = s.rel.split('/')[1]
      for (const target of relativeImports(s.file, s.text)) {
        const [, feature, layer] = target.split('/')
        if (target.startsWith('features/') && feature !== own && (layer === 'data' || layer === 'domain') && target !== CONTRACT) {
          offenders.push(`${s.rel} -> ${target}`)
        }
      }
    }
    expect(offenders).toEqual([])
  })

  it('domain/ stays pure: no React, no stores, no storage, no routing, no browser globals', () => {
    const offenders = sources
      .filter((s) => /^features\/[^/]+\/domain\//.test(s.rel))
      .filter((s) => /from\s+['"](react|react-dom|zustand|idb-keyval|react-router-dom)['"]/.test(s.text) || /\b(window|document|localStorage|sessionStorage|indexedDB)\.[A-Za-z_]/.test(code(s.text)))
      .map((s) => s.rel)
    expect(offenders).toEqual([])
  })
})

describe('conventions (CLAUDE.md section 4)', () => {
  it('no component subscribes to a whole store: it re-renders on every live tick', () => {
    const offenders = sources.filter((s) => /\buse(Scope|Dashboard|Ui|Auth)\(\s*\)/.test(code(s.text))).map((s) => s.rel)
    expect(offenders).toEqual([])
  })

  it('only shared/api/ calls fetch, so no caller decides alone what a failure means', () => {
    const offenders = sources.filter((s) => !s.rel.startsWith('shared/api/') && /\bfetch\(/.test(code(s.text))).map((s) => s.rel)
    expect(offenders).toEqual([])
  })

  it('no `any`', () => {
    const offenders = sources.filter((s) => /(:\s*any(?=\s*[;,)=|&\]>[])|\bas any\b|<any>)/.test(code(s.text))).map((s) => s.rel)
    expect(offenders).toEqual([])
  })

  it('no stray console.log or console.debug', () => {
    const offenders = sources.filter((s) => /console\.(log|debug)\(/.test(code(s.text))).map((s) => s.rel)
    expect(offenders).toEqual([])
  })

  it('no hard-coded hex colours in components: colours come from tokens', () => {
    const offenders = sources
      .filter((s) => s.rel.endsWith('.tsx'))
      .filter((s) => /['"`#][^'"`\s]*#[0-9a-fA-F]{3,8}\b/.test(code(s.text).replace(/href="#[\w-]+"/g, '')))
      .map((s) => s.rel)
    expect(offenders).toEqual([])
  })
})
