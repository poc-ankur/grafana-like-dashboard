/**
 * Salvaging a damaged saved dashboard: keep every panel that is still valid,
 * drop only the broken ones, and never invent data.
 */

import { describe, expect, it } from 'vitest'
import { makePanelSpec } from '../../../test/factories'
import { dashboardSchema } from './panelSpec'
import { salvageDashboard } from './salvage'

const good = (title: string) => makePanelSpec({ title })

describe('salvageDashboard', () => {
  it('keeps the valid panels and drops only the damaged one', () => {
    const a = good('A')
    const c = good('C')
    const broken = { ...good('B'), viz: 'not-a-chart' }

    const out = salvageDashboard({ id: 'default', name: 'Mine', panels: [a, broken, c] })

    expect(out.kept).toBe(2)
    expect(out.dropped).toBe(1)
    expect(out.dashboard!.panels.map((p) => p.title)).toEqual(['A', 'C'])
    expect(out.dashboard!.name).toBe('Mine')
    expect(dashboardSchema.safeParse(out.dashboard).success).toBe(true)
  })

  it('drops a panel with an empty title, the kind of damage a bad edit once saved', () => {
    const out = salvageDashboard({ id: 'default', name: 'Mine', panels: [good('A'), { ...good('B'), title: '' }] })
    expect(out.kept).toBe(1)
    expect(out.dropped).toBe(1)
  })

  it('sets aside a second panel that reuses an id, instead of merging them', () => {
    const a = good('A')
    const out = salvageDashboard({ id: 'default', name: 'Mine', panels: [a, { ...good('B'), id: a.id }] })
    expect(out.dashboard!.panels).toHaveLength(1)
    expect(out.dropped).toBe(1)
  })

  it('falls back to the starter name and id when only the wrapper is damaged', () => {
    const out = salvageDashboard({ id: 42, name: '', panels: [good('A')] })
    expect(out.dashboard!.id).toBe('default')
    expect(out.dashboard!.name).toBe('Fleet overview')
    expect(out.kept).toBe(1)
    expect(out.dropped).toBe(0)
  })

  it('returns no dashboard when no panel survives, and says how many were lost', () => {
    const out = salvageDashboard({ id: 'default', name: 'x', panels: [{ nonsense: true }, null, 7] })
    expect(out.dashboard).toBeNull()
    expect(out.kept).toBe(0)
    expect(out.dropped).toBe(3)
  })

  it.each([undefined, null, 'text', 7, [], {}, { panels: 'nope' }])('returns nothing, without throwing, for %j', (raw) => {
    expect(salvageDashboard(raw)).toEqual({ dashboard: null, kept: 0, dropped: 0 })
  })
})
