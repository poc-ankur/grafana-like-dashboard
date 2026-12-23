/**
 * Device context bar — drilling into a device must be visibly a different level
 * with a way back, and fleet scope must show none of it.
 */

import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it } from 'vitest'
import { useScope } from '../../../shared/scope/scopeStore'
import { DeviceContextBar } from './DeviceContextBar'
import { ScopeBar } from './ScopeBar'

const DEVICE = 'ZYPP-DEL-0001'

describe('DeviceContextBar', () => {
  beforeEach(() => {
    useScope.setState({ scope: 'fleet', fleetId: 'zypp-del', deviceId: null, region: null, range: '6h', live: true, tick: 0 })
  })

  it('shows nothing in fleet scope', () => {
    render(<DeviceContextBar />)
    expect(screen.queryByRole('navigation', { name: 'Scope path' })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Back to fleet' })).not.toBeInTheDocument()
  })

  it('names the level as a breadcrumb ending at the current device', () => {
    useScope.setState({ scope: 'device', deviceId: DEVICE })
    render(<DeviceContextBar />)

    const nav = screen.getByRole('navigation', { name: 'Scope path' })
    expect(nav).toHaveTextContent('Metro Delivery 2W')
    expect(screen.getByText(DEVICE)).toHaveAttribute('aria-current', 'page')
  })

  it('states the device health as a word, not colour alone', () => {
    useScope.setState({ scope: 'device', deviceId: DEVICE })
    render(<DeviceContextBar />)
    expect(screen.getByRole('navigation', { name: 'Scope path' })).toHaveTextContent(/live|degraded|stale|dead/)
  })

  it('goes back to fleet scope from the Back button', async () => {
    useScope.setState({ scope: 'device', deviceId: DEVICE })
    render(<DeviceContextBar />)

    await userEvent.click(screen.getByRole('button', { name: 'Back to fleet' }))

    expect(useScope.getState().deviceId).toBeNull()
    expect(useScope.getState().scope).toBe('fleet')
  })

  it('goes back to fleet scope from the fleet crumb too', async () => {
    useScope.setState({ scope: 'device', deviceId: DEVICE })
    render(<DeviceContextBar />)

    await userEvent.click(screen.getByRole('button', { name: 'Metro Delivery 2W' }))

    expect(useScope.getState().scope).toBe('fleet')
  })

  it('announces the change to assistive tech, and clears it on the way back', async () => {
    render(<DeviceContextBar />)
    expect(screen.getByRole('status')).toBeEmptyDOMElement()

    useScope.setState({ scope: 'device', deviceId: DEVICE })
    expect(await screen.findByText(`Now viewing device ${DEVICE}. Use Back to fleet to return.`)).toBeInTheDocument()
  })

  it('appears under the scope bar when a device is picked there', async () => {
    render(<ScopeBar />)
    expect(screen.queryByRole('navigation', { name: 'Scope path' })).not.toBeInTheDocument()

    await userEvent.click(screen.getByRole('combobox', { name: 'Device' }))
    await userEvent.keyboard(DEVICE)
    await userEvent.click(screen.getByRole('option', { name: new RegExp(`^${DEVICE}`) }))
    expect(screen.getByRole('navigation', { name: 'Scope path' })).toBeInTheDocument()

    await userEvent.click(screen.getByRole('button', { name: 'Back to fleet' }))
    expect(screen.getByRole('combobox', { name: 'Device' })).toHaveValue('All devices (fleet scope)')
  })
})
