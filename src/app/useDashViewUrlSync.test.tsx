/**
 * URL synchronisation for the active Dashboards view — mirrors
 * features/scope/useUrlSync.test.tsx's own shape. The two hooks write into
 * the same query string, so the second test here is the one that actually
 * matters: a scope change must never erase ?view=, and vice versa.
 */

import { act, renderHook } from '@testing-library/react'
import { beforeEach, describe, expect, it } from 'vitest'
import { useUi } from './uiStore'
import { useDashViewUrlSync } from './useDashViewUrlSync'
import { useScope } from '../features/scope/data/scopeStore'
import { useUrlSync } from '../features/scope/useUrlSync'

function withUrl(search: string) {
  window.history.pushState({}, '', `/dashboards${search}`)
}

beforeEach(() => {
  useUi.setState({ dashView: 'board' })
  useScope.setState({
    scope: 'fleet',
    fleetId: 'zypp-del',
    deviceId: null,
    region: null,
    range: '6h',
    live: true,
    tick: 0,
  })
})

describe('useDashViewUrlSync', () => {
  it('restores a valid view from the URL', () => {
    withUrl('?view=ledger')
    renderHook(() => useDashViewUrlSync())
    expect(useUi.getState().dashView).toBe('ledger')
  })

  it('ignores an unknown view value rather than adopting it', () => {
    withUrl('?view=not-a-real-view')
    renderHook(() => useDashViewUrlSync())
    expect(useUi.getState().dashView).toBe('board')
  })

  it('writes the chosen view into the URL', () => {
    withUrl('')
    renderHook(() => useDashViewUrlSync())
    act(() => useUi.getState().setDashView('topology'))
    expect(window.location.search).toMatch(/view=topology/)
  })

  it('a scope change does not erase ?view=, and a view change does not erase scope params', () => {
    withUrl('?view=orbit&fleet=lectrix-blr&range=1h')
    renderHook(() => {
      useUrlSync()
      useDashViewUrlSync()
    })

    expect(useUi.getState().dashView).toBe('orbit')
    expect(useScope.getState().fleetId).toBe('lectrix-blr')

    act(() => useScope.getState().setRange('24h'))
    expect(window.location.search).toMatch(/view=orbit/)
    expect(window.location.search).toMatch(/range=24h/)

    act(() => useUi.getState().setDashView('ledger'))
    expect(window.location.search).toMatch(/fleet=lectrix-blr/)
    expect(window.location.search).toMatch(/view=ledger/)
  })
})
