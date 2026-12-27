// @vitest-environment node
/**
 * Vercel runs the Node functions as plain ES modules, where an import without an
 * extension fails at run time. Vite and Vitest hide that, so it is checked here.
 */

import { existsSync, readdirSync, readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'

const ROOT = fileURLToPath(new URL('../', import.meta.url))

describe('imports reachable from a serverless function', () => {
  it('all name a file extension', () => {
    const queue = readdirSync(join(ROOT, 'api'))
      .filter((f) => f.endsWith('.ts') && !f.includes('.test.'))
      .map((f) => join(ROOT, 'api', f))
    const seen = new Set<string>()
    const bare: string[] = []
    while (queue.length > 0) {
      const file = queue.pop()!
      if (seen.has(file)) continue
      seen.add(file)
      // Type-only imports are erased before anything runs.
      const code = readFileSync(file, 'utf8').replace(/import type [^;]*?from\s+['"][^'"]+['"]/g, '')
      for (const [, spec] of code.matchAll(/(?:from\s+|import\(\s*)['"](\.{1,2}\/[^'"]+)['"]/g)) {
        if (spec!.endsWith('.json')) continue
        if (!spec!.endsWith('.js')) bare.push(`${file} -> ${spec}`)
        const target = join(dirname(file), spec!.replace(/\.js$/, ''))
        const found = [`${target}.ts`, `${target}.tsx`].find((p) => existsSync(p))
        if (found) queue.push(found)
      }
    }
    expect(bare).toEqual([])
    expect(seen.size).toBeGreaterThan(20)
  })
})
