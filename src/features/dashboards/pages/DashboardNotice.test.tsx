/**
 * The banner that tells the user what happened to their saved work. It must say
 * what actually happened, offer the original back, and never claim a backup
 * that was not made.
 */

import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it, vi } from 'vitest'

const backup = vi.hoisted(() => ({ text: null as string | null, unreachable: false }))
vi.mock('../../../shared/storage/workspace', async (importOriginal) => ({ ...(await importOriginal()), 
  get: vi.fn(async (key: string) => {
    if (backup.unreachable) throw new Error('offline')
    return key === 'byteprism.dashboard.backup' && backup.text ? JSON.parse(backup.text) : undefined
  }),
  set: vi.fn(async () => {}),
}))

const { useDashboard } = await import('../data/dashboardsStore')
const { DashboardNotice } = await import('./DashboardNotice')
const { useSaveStatus } = await import('../../../shared/storage/workspace')
const { useSessionStatus } = await import('../../../shared/api/sessionStatus')
const { errorFromReply } = await import('../../../shared/api/apiError')
const { useErrorToast } = await import('../../../shared/ui/errorToast')

beforeEach(() => {
  backup.text = null
  backup.unreachable = false
  useSaveStatus.setState({ problems: {} })
  useSessionStatus.setState({ expired: false, asking: false })
  useDashboard.setState({ notice: null })
})

describe('DashboardNotice', () => {
  it('renders nothing while there is nothing to tell', () => {
    const { container } = render(<DashboardNotice />)
    expect(container).toBeEmptyDOMElement()
  })

  it('says how many panels were kept and set aside, as an alert, and offers the backup', () => {
    useDashboard.setState({ notice: { kind: 'salvaged', kept: 11, dropped: 1, backedUp: true } })
    render(<DashboardNotice />)

    const alert = screen.getByRole('alert')
    expect(alert).toHaveTextContent('We kept 11 panels and set aside 1 that was damaged.')
    expect(alert).toHaveTextContent('Your original is saved as a backup.')
    expect(screen.getByRole('button', { name: 'Download backup' })).toBeInTheDocument()
  })

  it('says a fresh dashboard was started when nothing could be kept', () => {
    useDashboard.setState({ notice: { kind: 'reset', dropped: 3, backedUp: true } })
    render(<DashboardNotice />)
    expect(screen.getByRole('alert')).toHaveTextContent('we started a fresh one')
  })

  it('never claims a backup that was not made, and offers no download for it', () => {
    useDashboard.setState({ notice: { kind: 'reset', dropped: 0, backedUp: false } })
    render(<DashboardNotice />)

    expect(screen.getByRole('alert')).toHaveTextContent('We could not save a backup, so your stored copy was left as it was.')
    expect(screen.queryByRole('button', { name: 'Download backup' })).not.toBeInTheDocument()
  })

  it('explains a rejected edit and offers no backup, since nothing was lost', () => {
    useDashboard.setState({ notice: { kind: 'edit-rejected' } })
    render(<DashboardNotice />)

    expect(screen.getByRole('alert')).toHaveTextContent('That change was not applied')
    expect(screen.queryByRole('button', { name: 'Download backup' })).not.toBeInTheDocument()
  })

  it('downloads the backup as a JSON file', async () => {
    backup.text = JSON.stringify({ savedAt: 1, original: { nonsense: true } })
    const url = vi.fn(() => 'blob:fake')
    const revoke = vi.fn()
    Object.assign(URL, { createObjectURL: url, revokeObjectURL: revoke })
    const click = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {})

    useDashboard.setState({ notice: { kind: 'reset', dropped: 0, backedUp: true } })
    render(<DashboardNotice />)
    await userEvent.click(screen.getByRole('button', { name: 'Download backup' }))

    expect(url).toHaveBeenCalledOnce()
    expect(click).toHaveBeenCalledOnce()
    expect(revoke).toHaveBeenCalledWith('blob:fake')
  })

  it('says so, rather than failing silently, when there is no backup to download', async () => {
    useDashboard.setState({ notice: { kind: 'reset', dropped: 0, backedUp: true } })
    render(<DashboardNotice />)

    await userEvent.click(screen.getByRole('button', { name: 'Download backup' }))

    expect(screen.getByRole('alert')).toHaveTextContent('No backup was found to download.')
  })

  // Regression: a failed request was reported as "No backup was found".
  it('does not say there is no backup when it could not find out', async () => {
    backup.unreachable = true
    useDashboard.setState({ notice: { kind: 'reset', dropped: 0, backedUp: true } })
    render(<DashboardNotice />)
    await userEvent.click(screen.getByRole('button', { name: 'Download backup' }))
    expect(useErrorToast.getState().shown?.message).toContain('could not be fetched')
    expect(screen.getByRole('alert')).not.toHaveTextContent('No backup was found')
  })

  it('goes away when dismissed', async () => {
    useDashboard.setState({ notice: { kind: 'edit-rejected' } })
    render(<DashboardNotice />)

    await userEvent.click(screen.getByRole('button', { name: 'Dismiss' }))

    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
    expect(useDashboard.getState().notice).toBeNull()
  })
})

describe('DashboardNotice — a change that was not saved', () => {
  const failed = (status: number, body: unknown = {}) => ({ type: 'failed' as const, error: errorFromReply(status, body) })

  it('says what failed, what became of the change, and the reference', () => {
    useSaveStatus.setState({ problems: { dashboards: failed(500, { ref: '7f3a91c2' }) } })
    render(<DashboardNotice />)
    expect(screen.getByRole('alert')).toHaveTextContent('We blew a fuse. Your latest change could not be saved. It is still on screen, and your next change will try again. Ref 7f3a91c2')
  })

  it('does not promise that a dashboard too large to store will save next time', () => {
    useSaveStatus.setState({ problems: { dashboards: failed(413) } })
    render(<DashboardNotice />)
    expect(screen.getByRole('alert')).toHaveTextContent('too large to store')
    expect(screen.getByRole('alert')).not.toHaveTextContent('next change will try again')
  })

  it('leaves an unsaved preference to its own message', () => {
    useSaveStatus.setState({ problems: { preferences: failed(500) } })
    render(<DashboardNotice />)
    expect(screen.queryByRole('alert')).toBeNull()
  })

  it('says changes are not being saved once the sign-in dialog is closed, and opens it again', async () => {
    useSessionStatus.setState({ expired: true, asking: true })
    const { rerender } = render(<DashboardNotice />)
    expect(screen.queryByRole('alert')).toBeNull()
    useSessionStatus.setState({ asking: false })
    rerender(<DashboardNotice />)
    expect(await screen.findByRole('alert')).toHaveTextContent('You are signed out, so your changes are not being saved.')
    await userEvent.click(screen.getByRole('button', { name: 'Sign in' }))
    expect(useSessionStatus.getState().asking).toBe(true)
  })
})

describe('DashboardNotice — some saved dashboards could not be read', () => {
  it('says how many, that the rest loaded, and where the original is', () => {
    useDashboard.setState({ notice: { kind: 'dashboards-lost', count: 2, dropped: 0, backedUp: true } })
    render(<DashboardNotice />)
    expect(screen.getByText(/2 saved dashboards could not be read and are not shown\. Your other dashboards loaded\. Your original is saved as a backup\./)).toBeVisible()
  })

  it('never claims a fresh start when only one dashboard of several was lost', () => {
    useDashboard.setState({ notice: { kind: 'dashboards-lost', count: 1, dropped: 0, backedUp: false } })
    render(<DashboardNotice />)
    expect(screen.queryByText(/started a fresh one/)).toBeNull()
    expect(screen.getByText(/1 saved dashboard could not be read and is not shown/)).toBeVisible()
  })
})
