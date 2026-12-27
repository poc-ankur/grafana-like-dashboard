/**
 * Two test projects, split by file extension.
 *
 *   *.test.ts   → node, no DOM. Pure logic in `domain/`, stores, workers.
 *   *.test.tsx  → jsdom + React. Components, hooks, user interaction.
 *
 * The split is deliberate: the majority of this suite tests pure functions and
 * should not pay for a DOM. If a `.test.ts` needs jsdom, the logic under test
 * is in the wrong layer — see CLAUDE.md §3.
 *
 * E2E lives in `e2e/` and runs under Playwright, not here.
 */

import { defineConfig } from 'vitest/config'
import react from '@vitejs/plugin-react'

export default defineConfig({
  test: {
    projects: [
      {
        test: {
          name: 'unit',
          environment: 'node',
          include: ['src/**/*.test.ts', 'api/**/*.test.ts'],
          setupFiles: ['./src/test/catalog.ts'],
          // The worker tests run real 1,200-device queries. That is well under
          // 5s normally but not under v8 coverage instrumentation (the default
          // limit made `npm run test:coverage` fail while `npm test` passed).
          testTimeout: 20_000,
        },
      },
      {
        plugins: [react()],
        test: {
          name: 'component',
          environment: 'jsdom',
          include: ['src/**/*.test.tsx'],
          setupFiles: ['./src/test/catalog.ts', './src/test/setup.ts'],
          restoreMocks: true,
        },
      },
    ],
    coverage: {
      provider: 'v8',
      include: ['src/**/*.{ts,tsx}'],
      exclude: ['src/test/**', 'src/**/*.test.{ts,tsx}', 'src/main.tsx', 'src/App.tsx'],
    },
  },
})
