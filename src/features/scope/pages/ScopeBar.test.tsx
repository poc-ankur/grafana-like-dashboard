/**
 * Scope bar — the controls every panel inherits.
 *
 * The behaviour under test is the coupling the store encodes and the markup
 * must not break: picking a device is what switches the dashboard into device
 * scope, picking a fleet clears the device, and the range group reports its
 * selection through aria-pressed rather than colour alone.
 */

import { act, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { useScope } from '../../../shared/scope/scopeStore'
import { useUi } from '../../../app/uiStore'
import { unfoldFor } from '../../../shared/help/targets'
import { ScopeBar } from './ScopeBar'

/** The device control is a type-to-search combobox: type part of an ID, pick the row. */
async function pickDevice(id: string) {
  await userEvent.click(screen.getByRole('combobox', { name: 'Device' }))
  await userEvent.keyboard(id)
  await userEvent.click(screen.getByRole('option', { name: new RegExp(`^${id}`) }))
}

describe('ScopeBar', () => {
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

  it('switches the dashboard into device scope when a device is picked', async () => {
    render(<ScopeBar />)

    await pickDevice('ZYPP-DEL-0001')

    expect(useScope.getState().deviceId).toBe('ZYPP-DEL-0001')
    expect(useScope.getState().scope).toBe('device')
  })

  it('returns to fleet scope when the device selection is cleared', async () => {
    render(<ScopeBar />)

    await pickDevice('ZYPP-DEL-0001')
    await userEvent.click(screen.getByRole('combobox', { name: 'Device' }))
    await userEvent.click(screen.getByRole('option', { name: 'All devices' }))

    expect(useScope.getState().deviceId).toBeNull()
    expect(useScope.getState().scope).toBe('fleet')
  })

  it('clears the selected device when the fleet changes', async () => {
    useScope.setState({ deviceId: 'ZYPP-DEL-0001', scope: 'device' })
    render(<ScopeBar />)

    await userEvent.selectOptions(screen.getByLabelText('Fleet'), 'lectrix-blr')

    expect(useScope.getState().fleetId).toBe('lectrix-blr')
    // A device from the old fleet must not survive the switch — it would query
    // a device that is not in scope.
    expect(useScope.getState().deviceId).toBeNull()
    expect(useScope.getState().scope).toBe('fleet')
  })

  it('reports the selected range through aria-pressed, not colour alone', async () => {
    render(<ScopeBar />)
    const group = screen.getByRole('group', { name: 'Time range' })

    expect(screen.getByRole('button', { name: '6h' })).toHaveAttribute('aria-pressed', 'true')

    await userEvent.click(screen.getByRole('button', { name: '24h' }))

    expect(useScope.getState().range).toBe('24h')
    expect(screen.getByRole('button', { name: '24h' })).toHaveAttribute('aria-pressed', 'true')
    expect(screen.getByRole('button', { name: '6h' })).toHaveAttribute('aria-pressed', 'false')
    expect(group).toBeVisible()
  })

  // A fleet with one region has nothing to narrow by; the control would be a
  // dead choice. (The scooter projects have one region each; the truck and
  // storage projects have several, and show it — see below.)
  it('hides the region control for a fleet with a single region', () => {
    render(<ScopeBar />)
    expect(screen.queryByLabelText('Region')).not.toBeInTheDocument()
  })

  it('still shows an active region filter, so it can be seen and cleared', async () => {
    useScope.setState({ region: 'Delhi NCR' })
    render(<ScopeBar />)

    const region = screen.getByLabelText('Region')
    expect(region).toHaveValue('Delhi NCR')

    await userEvent.selectOptions(region, '')
    expect(useScope.getState().region).toBeNull()
  })

  // The list used to stop at the first 40 of 1,200 devices, so most of them
  // could not be reached at all.
  it('reaches a device far past the old 40-device cut-off, by typing part of its ID', async () => {
    render(<ScopeBar />)

    await pickDevice('ZYPP-DEL-1199')

    expect(useScope.getState().deviceId).toBe('ZYPP-DEL-1199')
    expect(screen.getByRole('combobox', { name: 'Device' })).toHaveValue('ZYPP-DEL-1199')
  })

  it('finds a device by the last digits alone', async () => {
    render(<ScopeBar />)
    await userEvent.click(screen.getByRole('combobox', { name: 'Device' }))
    await userEvent.keyboard('1199')

    expect(screen.getByRole('option', { name: 'ZYPP-DEL-1199' })).toBeInTheDocument()
  })

  it('shows the scoped device in the control, never "All devices", while panels read one', () => {
    useScope.setState({ deviceId: 'ZYPP-DEL-0050', scope: 'device' })
    render(<ScopeBar />)

    expect(screen.getByRole('combobox', { name: 'Device' })).toHaveValue('ZYPP-DEL-0050')
  })

  it('is the page toolbar: the page hands its actions in on the right', () => {
    render(<ScopeBar actions={<button type="button">New panel</button>} />)
    expect(screen.getByRole('button', { name: 'New panel' })).toBeInTheDocument()
  })

  it('names the live state in the one Live control and toggles it', async () => {
    render(<ScopeBar />)
    const live = screen.getByRole('button', { name: 'Live · 30s' })
    expect(live).toHaveAttribute('aria-pressed', 'true')

    await userEvent.click(live)
    expect(useScope.getState().live).toBe(false)
    expect(screen.getByRole('button', { name: 'Paused' })).toHaveAttribute('aria-pressed', 'false')
  })

  // The demo control left the toolbar (it is in the command palette), but a
  // forced state must never be silent: every panel is lying on purpose.
  it('has no force-state dropdown, and shows a clearable chip only while one is in force', async () => {
    useUi.setState({ forcedFault: null })
    const { rerender } = render(<ScopeBar />)
    expect(screen.queryByLabelText('Force a panel state')).not.toBeInTheDocument()
    expect(screen.queryByText(/Forced:/)).not.toBeInTheDocument()

    useUi.setState({ forcedFault: 'error' })
    rerender(<ScopeBar />)
    expect(screen.getByText(/Demo mode: error/)).toBeInTheDocument()

    await userEvent.click(screen.getByRole('button', { name: /Demo mode: error/ }))
    expect(useUi.getState().forcedFault).toBeNull()
  })
})

describe('ScopeBar — Bytebeam projects', () => {
  beforeEach(() => {
    useScope.setState({ scope: 'fleet', fleetId: 'zypp-del', deviceId: null, region: null, range: '6h', live: true, tick: 0 })
  })

  it('calls the tenant selector "Fleet" and gives each its device count', () => {
    render(<ScopeBar />)
    expect(screen.getByRole('combobox', { name: 'Fleet' })).toHaveDisplayValue('Metro Delivery 2W · 1200 devices')
    expect(screen.getByRole('option', { name: 'Long-haul Trucks · 320 devices' })).toBeInTheDocument()
  })

  it('lists the truck corridors as regions', () => {
    useScope.setState({ fleetId: 'haul-trk' })
    render(<ScopeBar />)
    expect(screen.getByRole('option', { name: 'Mumbai–Pune' })).toBeInTheDocument()
  })
})

describe('ScopeBar — on a phone', () => {
  const realMatchMedia = window.matchMedia
  beforeEach(() => {
    window.matchMedia = ((query: string) => ({ matches: query === '(max-width: 639px)', media: query, addEventListener: () => {}, removeEventListener: () => {} })) as unknown as typeof window.matchMedia
    useScope.setState({ scope: 'fleet', fleetId: 'zypp-del', deviceId: null, region: null, range: '6h', live: true, tick: 0 })
  })
  afterEach(() => {
    window.matchMedia = realMatchMedia
  })

  const controls = () => document.getElementById('scope-controls')!
  const summary = () => screen.getByRole('button', { name: /filters$/ })

  it('folds the controls behind one row that says what the scope is', () => {
    render(<ScopeBar />)
    expect(summary()).toHaveAttribute('aria-expanded', 'false')
    expect(summary()).toHaveTextContent('Metro Delivery 2W')
    expect(summary()).toHaveTextContent('All devices · 6h · Live')
    expect(controls()).toHaveAttribute('data-folded')
  })

  it('opens and closes from that row', async () => {
    render(<ScopeBar />)
    await userEvent.click(summary())
    expect(summary()).toHaveAttribute('aria-expanded', 'true')
    expect(controls()).not.toHaveAttribute('data-folded')
    await userEvent.click(summary())
    expect(controls()).toHaveAttribute('data-folded')
  })

  it('opens when Help points at a control folded inside it', () => {
    render(<ScopeBar />)
    act(() => unfoldFor('[data-help="range"]'))
    expect(controls()).not.toHaveAttribute('data-folded')
  })

  it('has no summary row on a wider window', () => {
    window.matchMedia = realMatchMedia
    render(<ScopeBar />)
    expect(screen.queryByRole('button', { name: /filters$/ })).not.toBeInTheDocument()
    expect(controls()).not.toHaveAttribute('data-folded')
  })

  it("puts the page's own actions in the bar", () => {
    render(<ScopeBar actions={<button type="button">New panel</button>} />)
    expect(controls()).toContainElement(screen.getByRole('button', { name: 'New panel' }))
  })
})

describe('the dropdown titles', () => {
  it('shows a visible title over each of the fleet, device and region dropdowns', () => {
    // Truck fleets run several corridors, so the region dropdown shows.
    useScope.setState({ fleetId: 'haul-trk', deviceId: null, region: null })
    render(<ScopeBar />)

    for (const title of ['Fleet', 'Device', 'Region']) {
      const label = screen.getByText(title, { selector: 'label' })
      expect(label).not.toHaveClass('sr-only')
    }
    expect(screen.getByRole('combobox', { name: 'Device' })).toBeInTheDocument()
    expect(screen.queryByText('Project')).toBeNull()
  })
})
