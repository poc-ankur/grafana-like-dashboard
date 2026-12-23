/**
 * URL synchronisation.
 *
 * The whole scope is URL-encoded so a dashboard can be shared as a link — that
 * claim only holds if a stale or doctored link degrades gracefully rather than
 * stranding every panel on "no devices match" with nothing in the scope bar's
 * own controls able to recover it.
 */

import { renderHook } from '@testing-library/react'
import { beforeEach, describe, expect, it } from 'vitest'
import { useScope } from '../../shared/scope/scopeStore'
import { useUrlSync } from './useUrlSync'

function withUrl(search: string) {
  window.history.pushState({}, '', `/dashboards${search}`)
}

beforeEach(() => {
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

describe('useUrlSync — reading an untrusted URL', () => {
  it('restores a full, valid scope from the URL', () => {
    withUrl('?fleet=lectrix-blr&device=LECTRIX-BLR-0003&region=Bengaluru&range=1h')
    renderHook(() => useUrlSync())

    const state = useScope.getState()
    expect(state.fleetId).toBe('lectrix-blr')
    expect(state.deviceId).toBe('LECTRIX-BLR-0003')
    expect(state.region).toBe('Bengaluru')
    expect(state.range).toBe('1h')
  })

  it('ignores an unknown fleet id rather than adopting it', () => {
    withUrl('?fleet=nope')
    renderHook(() => useUrlSync())
    expect(useScope.getState().fleetId).toBe('zypp-del')
  })

  it('drops a device id that does not exist in the catalog', () => {
    withUrl('?device=BOGUS-0001')
    renderHook(() => useUrlSync())
    expect(useScope.getState().deviceId).toBeNull()
  })

  it('drops a device that exists but belongs to a different fleet than the one being landed on', () => {
    // No ?fleet= here, so the target fleet is the current one (zypp-del);
    // this device is real, just not in that fleet.
    withUrl('?device=LECTRIX-BLR-0003')
    renderHook(() => useUrlSync())
    expect(useScope.getState().deviceId).toBeNull()
    expect(useScope.getState().fleetId).toBe('zypp-del')
  })

  it('ignores an invalid range, leaving the current one in place', () => {
    withUrl('?range=99h')
    renderHook(() => useUrlSync())
    expect(useScope.getState().range).toBe('6h')
  })

  it('treats an empty device param as explicitly fleet scope', () => {
    useScope.setState({ deviceId: 'ZYPP-DEL-0001', scope: 'device' })
    withUrl('?device=')
    renderHook(() => useUrlSync())
    expect(useScope.getState().deviceId).toBeNull()
  })
})

describe('useUrlSync — links shared before a region was renamed', () => {
  it('opens an old Bangalore link on the Bengaluru devices', () => {
    withUrl('?fleet=lectrix-blr&region=Bangalore')
    renderHook(() => useUrlSync())
    expect(useScope.getState().region).toBe('Bengaluru')
  })
})
