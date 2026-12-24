# Playbook: Test Engineer

How tests are written in this repository. Agent: [`test-engineer`](../../.claude/agents/test-engineer.md).

## Layers and where they live

| Layer | Env | Glob | Script |
| --- | --- | --- | --- |
| Unit | `node` | `src/**/*.test.ts` | `npm run test:unit` |
| Component | `jsdom` | `src/**/*.test.tsx` | `npm run test:component` |
| E2E | Chromium | `e2e/**/*.spec.ts` | `npm run test:e2e` |

Both Vitest projects run under `npm run test`. The split is by file extension —
a `.test.ts` gets no DOM, a `.test.tsx` does. If a logic test needs jsdom, the
logic is in the wrong place; tell `architect`.

## Choosing the layer

Lowest layer that can prove the behaviour.

- **`domain/` is pure.** `gridEngine`, `panelSpec`, `narrate`, `stats`, `lttb`,
  `prng`, `generator`, `repair`, `migrate` — all unit-testable directly with no
  mocks and no DOM. Most of the suite belongs here.
- **Stores** (`authStore`, `scopeStore`, `dashboardsStore`, `uiStore`) are
  Zustand singletons. Test them as unit tests by calling actions on
  `useX.getState()` and asserting the new state — no React needed.
- **Component** when a user event or rendered output is the behaviour: the
  login form rejecting a malformed email, the ask bar disabling its button on
  empty input, a panel body rendering a stale label.
- **E2E** only for journeys that cross the app: sign in → add a panel → it
  persists across a reload.

## Unit tests

```ts
import { describe, expect, it } from 'vitest'
import { effectiveThresholds, makePanel } from './panelSpec'

describe('effectiveThresholds', () => {
  it('falls back to the catalog when the panel defines none', () => {
    const spec = makePanel({ title: 'Cell temperature', viz: 'timeseries', stream: 'battery', field: 'cell_temp_max_c' })
    expect(effectiveThresholds(spec)).not.toHaveLength(0)
  })
})
```

Name the behaviour, not the function: `it('excludes stale devices from the
fleet average')`, never `it('works')`.

## Component tests

`src/test/setup.ts` runs automatically for the component project: it clears the
DOM between tests, resets storage, and shims `matchMedia`, `ResizeObserver` and
IndexedDB. Check it before shimming anything yourself.

```tsx
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import { beforeEach, describe, expect, it } from 'vitest'
import { useAuth } from '../data/authStore'
import { LoginPage } from './LoginPage'

describe('LoginPage', () => {
  beforeEach(() => {
    useAuth.setState({ user: null })
    localStorage.clear()
    sessionStorage.clear()
  })

  it('rejects a malformed email without signing in', async () => {
    render(<MemoryRouter><LoginPage /></MemoryRouter>)
    await userEvent.type(screen.getByLabelText('Email'), 'not-an-email')
    await userEvent.type(screen.getByLabelText('Password'), 'anything')
    await userEvent.click(screen.getByRole('button', { name: 'Log in' }))

    expect(screen.getByRole('alert')).toHaveTextContent('valid email')
    expect(useAuth.getState().user).toBeNull()
  })
})
```

Queries, in order of preference: `getByRole` with a name → `getByLabelText` →
`getByText`. A `data-testid` is a last resort, and needing one usually means a
control is missing its accessible name — report that as a bug rather than
working around it.

Anything rendering a route needs a `MemoryRouter`. Anything rendering a panel
needs a spec from `src/test/factories.ts`.

## E2E tests

Playwright starts the dev server itself (`webServer` in `playwright.config.ts`).
Never start it by hand, never hardcode a port other than the config's.

```ts
import { expect, test } from '@playwright/test'

test('a panel added from the ask bar survives a reload', async ({ page }) => {
  await page.goto('/login')
  await page.getByLabel('Email').fill('operator@fleet.test')
  await page.getByLabel('Password').fill('demo')
  await page.getByRole('button', { name: 'Log in' }).click()
  await expect(page.getByRole('heading', { name: 'BytePrism' })).toBeVisible()
  // …
})
```

Sign-in is the precondition for everything; `e2e/fixtures.ts` has a `signIn`
helper. Use web-first assertions (`await expect(locator).toBeVisible()`) which
retry — never `waitForTimeout`.

## Hard rules

1. **A test that cannot fail is worse than none.** Before finishing, name the
   one-character source change that would break it. If there isn't one, rewrite.
2. **Regression test first, observed failing.** For a bug fix, run it against the
   unfixed code and confirm the failure. Report both runs.
3. **Determinism.** The generator is seeded — the same window returns the same
   numbers. Use that. Never assert on a value you did not derive.
4. **Fake timers for the ticker.** `vi.useFakeTimers()`, advance explicitly,
   restore in `afterEach`.
5. **Reset singletons in `beforeEach`.** Stores, `localStorage`,
   `sessionStorage`, IndexedDB. Leaks between tests are the most common
   false green in this repo.
6. **Never weaken a test to get green.** No `.skip`, no loosened assertion, no
   widened tolerance. A failure means the source is wrong until proven otherwise.
7. **No real network.** The Worker generator is the data source. The one request,
   `/api/assistant`, is always stubbed (`withoutModel` in `e2e/fixtures.ts`).

## When the hook blocks you

`.claude/hooks/require-tests.mjs` refuses to end a turn when `src/` or `api/`
changed with no test change. That is the signal to write the test, not to find
a way around it. Decide the layer from the table above, write it, run it, and
report what it would catch.
