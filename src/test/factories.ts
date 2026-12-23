/**
 * Test factories.
 *
 * Hand-writing a PanelSpec in a test is a trap: `panelSpecSchema` has defaults
 * and constraints, so a plausible-looking literal may not parse, and the test
 * then fails for a reason that has nothing to do with the behaviour under test.
 * Build specs through `makePanelSpec` instead — it goes through the real
 * `makePanel`, so a spec that comes out of here is one the app could have made.
 *
 * The QueryResult helpers exist for the same reason: the union is the contract
 * panels render against, and a test that fabricates a half-shaped `ok` result
 * proves nothing about the real one.
 */

import { makePanel, type PanelSpec, type VizType } from '../features/dashboards/domain/panelSpec'
import type { Freshness, QueryResult, Series, SnapshotRow } from '../shared/query/types'

/** A real stream/field pair from the catalog — not a made-up one. */
export const SAMPLE_FIELD = { stream: 'battery', field: 'pack_voltage_v' } as const

export function makePanelSpec(overrides: Partial<Parameters<typeof makePanel>[0]> = {}): PanelSpec {
  return makePanel({
    title: 'Pack voltage',
    viz: 'timeseries' as VizType,
    stream: SAMPLE_FIELD.stream,
    field: SAMPLE_FIELD.field,
    ...overrides,
  })
}

const MINUTE = 60_000

/**
 * A deterministic series. `points` defaults to a flat-ish ramp so a test that
 * cares about shape can override it, and one that does not gets stable numbers.
 */
export function makeSeries(overrides: Partial<Series> = {}): Series {
  const now = 1_700_000_000_000
  const points = overrides.points ?? Array.from({ length: 12 }, (_, i) => [now - (11 - i) * MINUTE, 50 + i] as const)
  const lastAt = overrides.lastAt ?? points.at(-1)?.[0] ?? now
  return {
    key: 'fleet',
    label: 'Fleet',
    points: [...points],
    lastAt,
    stale: false,
    deviceCount: 10,
    staleCount: 0,
    ...overrides,
  }
}

export function makeSnapshotRow(overrides: Partial<SnapshotRow> = {}): SnapshotRow {
  return {
    deviceId: 'ZYPP-DEL-0001',
    value: 52.4,
    lastAt: 1_700_000_000_000,
    stale: false,
    health: 'live',
    model: 'zypp-v2',
    firmware: '2.4.1',
    region: 'Delhi',
    cohort: 'A',
    ...overrides,
  }
}

export function makeFreshness(overrides: Partial<Freshness> = {}): Freshness {
  return {
    lastAt: 1_700_000_000_000,
    expectedEverySec: 60,
    stale: false,
    staleCount: 0,
    totalCount: 10,
    ...overrides,
  }
}

/** The four QueryResult variants, fully shaped. Use these over literals. */
export const result = {
  loading: (): QueryResult => ({ status: 'loading' }),

  ok: (overrides: Partial<Extract<QueryResult, { status: 'ok' }>> = {}): QueryResult => ({
    status: 'ok',
    series: [makeSeries()],
    rows: [makeSnapshotRow()],
    freshness: makeFreshness(),
    tookMs: 4,
    ...overrides,
  }),

  empty: (reason: Extract<QueryResult, { status: 'empty' }>['reason'] = 'no-data-in-range'): QueryResult => ({
    status: 'empty',
    reason,
  }),

  error: (message = 'Worker stopped responding'): QueryResult => ({
    status: 'error',
    error: { code: 'worker-fault', message },
    retry: () => {},
  }),
}

/**
 * A series whose last reading is older than the stream allows — the state this
 * product exists to never misrepresent. Reach for this in any test about
 * aggregation, averaging, or chart rendering.
 */
export function makeStaleSeries(overrides: Partial<Series> = {}): Series {
  return makeSeries({
    stale: true,
    lastAt: 1_700_000_000_000 - 45 * MINUTE,
    staleCount: 3,
    ...overrides,
  })
}
