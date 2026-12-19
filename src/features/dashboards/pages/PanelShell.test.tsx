/**
 * PanelShell — the one place all six data states are implemented. Every
 * visualization leans on this rendering correctly; this is the newest and
 * thinnest-tested layer in the app.
 */

import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import { makeFreshness, result } from '../../../test/factories'
import { PanelShell } from './PanelShell'

const noop = () => {}
const renderNothing = () => null

describe('PanelShell — loading and error', () => {
  it('shows the loading skeleton and marks the section busy', () => {
    render(
      <PanelShell title="Pack voltage" result={result.loading()}>
        {renderNothing}
      </PanelShell>,
    )
    expect(screen.getByText('Loading')).toBeInTheDocument()
    expect(document.querySelector('section')).toHaveAttribute('aria-busy', 'true')
  })

  it('shows the error message and calls retry', async () => {
    const retry = vi.fn()
    render(
      <PanelShell title="Pack voltage" result={{ status: 'error', error: { code: 'worker-fault', message: 'Worker stopped responding' }, retry }}>
        {renderNothing}
      </PanelShell>,
    )
    expect(screen.getByText('Query failed')).toBeVisible()
    expect(screen.getByText('Worker stopped responding')).toBeVisible()
    await userEvent.click(screen.getByRole('button', { name: 'Retry' }))
    expect(retry).toHaveBeenCalledTimes(1)
  })
})

describe('PanelShell — the three empty reasons read and act differently', () => {
  it('no-devices offers Clear filters and calls onClearFilters', async () => {
    const onClearFilters = vi.fn()
    render(
      <PanelShell title="x" result={result.empty('no-devices')} onClearFilters={onClearFilters} onWidenRange={noop}>
        {renderNothing}
      </PanelShell>,
    )
    expect(screen.getByText('No devices match these filters')).toBeVisible()
    const button = screen.getByRole('button', { name: 'Clear filters' })
    await userEvent.click(button)
    expect(onClearFilters).toHaveBeenCalledTimes(1)
    expect(screen.queryByRole('button', { name: 'Widen to the next range' })).toBeNull()
  })

  it('no-data-in-range offers Widen and calls onWidenRange', async () => {
    const onWidenRange = vi.fn()
    render(
      <PanelShell title="x" result={result.empty('no-data-in-range')} onClearFilters={noop} onWidenRange={onWidenRange}>
        {renderNothing}
      </PanelShell>,
    )
    expect(screen.getByText('No readings in this window')).toBeVisible()
    await userEvent.click(screen.getByRole('button', { name: 'Widen to the next range' }))
    expect(onWidenRange).toHaveBeenCalledTimes(1)
    expect(screen.queryByRole('button', { name: 'Clear filters' })).toBeNull()
  })

  it('never-reported offers no action at all', () => {
    render(
      <PanelShell title="x" result={result.empty('never-reported')} onClearFilters={noop} onWidenRange={noop}>
        {renderNothing}
      </PanelShell>,
    )
    expect(screen.getByText('This stream has never reported')).toBeVisible()
    expect(screen.queryByRole('button', { name: 'Clear filters' })).toBeNull()
    expect(screen.queryByRole('button', { name: 'Widen to the next range' })).toBeNull()
  })
})

describe('PanelShell — the ok state', () => {
  it('renders the stale badge and the "not reporting" footer when freshness says stale', () => {
    render(
      <PanelShell
        title="x"
        result={result.ok({ freshness: makeFreshness({ stale: true, staleCount: 3, totalCount: 40 }) })}
      >
        {renderNothing}
      </PanelShell>,
    )
    expect(screen.getByText(/^stale ·/)).toBeVisible()
    expect(screen.getByText('3/40 not reporting')).toBeVisible()
  })

  it('shows no "not reporting" text at all when nothing is stale', () => {
    render(
      <PanelShell title="x" result={result.ok({ freshness: makeFreshness({ stale: false, staleCount: 0, totalCount: 40 }) })}>
        {renderNothing}
      </PanelShell>,
    )
    expect(screen.queryByText(/not reporting/)).toBeNull()
  })

  it('passes series, rows and freshness through to its children', () => {
    const ok = result.ok() as Extract<ReturnType<typeof result.ok>, { status: 'ok' }>
    const children = vi.fn((_data: { series: typeof ok.series; rows: typeof ok.rows; freshness: typeof ok.freshness }) => null)
    render(
      <PanelShell title="x" result={ok}>
        {children}
      </PanelShell>,
    )
    expect(children).toHaveBeenCalledTimes(1)
    const arg = children.mock.calls[0]![0]
    expect(arg.series).toBe(ok.series)
    expect(arg.rows).toBe(ok.rows)
  })

  it('shows the quiet refreshing dot without tearing down to a skeleton', () => {
    render(
      <PanelShell title="x" result={result.ok()} refreshing>
        {() => <p>real data here</p>}
      </PanelShell>,
    )
    expect(screen.getByText('real data here')).toBeVisible()
    expect(screen.getByTitle('Updating')).toBeInTheDocument()
    expect(screen.queryByText('Loading')).toBeNull()
  })

  it('reads amber for a few silent devices and red once a tenth or more are', () => {
    const { rerender } = render(
      <PanelShell title="x" result={result.ok({ freshness: makeFreshness({ stale: true, staleCount: 3, totalCount: 40 }) })}>
        {() => null}
      </PanelShell>,
    )
    expect(screen.getByText('3/40 not reporting')).toHaveClass('text-warn-ink')

    rerender(
      <PanelShell title="x" result={result.ok({ freshness: makeFreshness({ stale: true, staleCount: 8, totalCount: 40 }) })}>
        {() => null}
      </PanelShell>,
    )
    expect(screen.getByText('8/40 not reporting')).toHaveClass('text-crit-ink')
  })
})

describe('PanelShell — room for the floating actions strip', () => {
  it('keeps the header clear of the strip when actions are given, and uses the full width when not', () => {
    const { rerender } = render(
      <PanelShell title="x" result={result.ok({})} actions={<span>strip</span>}>
        {renderNothing}
      </PanelShell>,
    )
    expect(document.querySelector('header')).toHaveClass('pr-8')

    rerender(
      <PanelShell title="x" result={result.ok({})}>
        {renderNothing}
      </PanelShell>,
    )
    expect(document.querySelector('header')).not.toHaveClass('pr-8')
  })

  it('wears the shared blended card edge, not a flat ring', () => {
    render(
      <PanelShell title="x" result={result.ok({})}>
        {renderNothing}
      </PanelShell>,
    )
    const card = document.querySelector('section')!
    expect(card).toHaveClass('card-edge')
    expect(card.className).not.toMatch(/ring-/)
  })
})
