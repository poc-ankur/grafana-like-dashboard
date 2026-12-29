/**
 * PanelShell — the one place all six data states are implemented. Every
 * visualization leans on this rendering correctly; this is the newest and
 * thinnest-tested layer in the app.
 */

import { render, screen, within } from '@testing-library/react'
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
      <PanelShell title="Pack voltage" result={{ status: 'error', error: { code: 'server-fault', message: 'Worker stopped responding' }, retry }}>
        {renderNothing}
      </PanelShell>,
    )
    expect(screen.getByText('Query failed')).toBeVisible()
    expect(screen.getByText('Worker stopped responding')).toBeVisible()
    await userEvent.click(screen.getByRole('button', { name: 'Retry' }))
    expect(retry).toHaveBeenCalledTimes(1)
  })
})

describe('PanelShell — a request that failed', () => {
  it('names the failure in place of the general heading', () => {
    render(
      <PanelShell title="x" result={{ status: 'error', error: { code: 'server-fault', heading: 'The server is on charge.', message: 'It is unavailable right now. Ref 7f3a91c2' }, retry: noop }}>
        {renderNothing}
      </PanelShell>,
    )
    expect(screen.getByText('The server is on charge.')).toBeVisible()
    expect(screen.getByText(/Ref 7f3a91c2/)).toBeVisible()
    expect(screen.queryByText('Query failed')).toBeNull()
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
    expect(screen.getByText("This fleet doesn't send this stream")).toBeVisible()
    expect(screen.queryByRole('button', { name: 'Clear filters' })).toBeNull()
    expect(screen.queryByRole('button', { name: 'Widen to the next range' })).toBeNull()
  })

  // A narrow tile has room for the title only, so the explanation drops out of
  // sight there. It must stay one hover away on the title, and still be read
  // out by a screen reader (visually hidden, not removed).
  it('keeps the explanation as the title tooltip and in the document for a narrow tile', () => {
    render(
      <PanelShell title="x" result={result.empty('never-reported')}>
        {renderNothing}
      </PanelShell>,
    )
    const heading = screen.getByText("This fleet doesn't send this stream")
    expect(heading).toHaveAttribute('title', expect.stringMatching(/^None of the devices in scope has ever reported it/))
    expect(screen.getByText(/^None of the devices in scope has ever reported it/)).toBeInTheDocument()
  })

  it('gives the error and the all-silent states the same tooltip', () => {
    const { unmount } = render(
      <PanelShell title="x" result={{ status: 'error', error: { code: 'server-fault', message: 'Worker stopped responding' }, retry: noop }}>
        {renderNothing}
      </PanelShell>,
    )
    expect(screen.getByText('Query failed')).toHaveAttribute('title', 'Worker stopped responding')
    unmount()

    render(
      <PanelShell title="x" result={result.ok({ series: [], rows: [], freshness: makeFreshness({ stale: true, staleCount: 4, totalCount: 4 }) })}>
        {renderNothing}
      </PanelShell>,
    )
    expect(screen.getByText('All 4 devices in scope have been silent for the whole window')).toHaveAttribute(
      'title',
      expect.stringMatching(/^Last data .*Nothing is drawn rather than a line they did not send\.$/),
    )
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
    expect(screen.getByText('3/40 not reporting').closest('p')).toHaveClass('text-warn-ink')

    rerender(
      <PanelShell title="x" result={result.ok({ freshness: makeFreshness({ stale: true, staleCount: 8, totalCount: 40 }) })}>
        {() => null}
      </PanelShell>,
    )
    expect(screen.getByText('8/40 not reporting').closest('p')).toHaveClass('text-crit-ink')
  })

  // Regression for the UI audit (E1): the stale line used to be `truncate`, so a
  // narrow stat tile showed "59/1200 …" — the one sentence that keeps the product
  // honest was the one that got cut.
  it('never truncates the not-reporting line: it shortens to a count and keeps the full sentence', () => {
    render(
      <PanelShell title="x" result={result.ok({ freshness: makeFreshness({ stale: true, staleCount: 59, totalCount: 1200 }) })}>
        {() => null}
      </PanelShell>,
    )
    const line = screen.getByText('59/1200 not reporting').closest('p')!
    expect(line).not.toHaveClass('truncate')
    expect(line).toHaveClass('whitespace-nowrap')
    // The compact form a narrow panel swaps to, for sighted users only.
    expect(screen.getByText('59 silent')).toHaveAttribute('aria-hidden', 'true')
    expect(line).toHaveAttribute(
      'title',
      '59 of 1200 devices have sent nothing for over three reporting intervals. They are excluded from this panel, not drawn as zero.',
    )
  })

  // UI audit (D3): Investigate is revealed on hover/focus where a pointer exists, so
  // it must stay in the tree and keyboard-reachable — hidden visually only.
  it('keeps Investigate reachable by role and keyboard even though it is revealed on hover', async () => {
    const onInvestigate = vi.fn()
    render(
      <PanelShell title="x" result={result.ok({})} onInvestigate={onInvestigate}>
        {() => null}
      </PanelShell>,
    )
    const investigate = screen.getByRole('button', { name: 'Investigate x' })
    investigate.focus()
    expect(investigate).toHaveFocus()
    await userEvent.keyboard('{Enter}')
    expect(onInvestigate).toHaveBeenCalledOnce()
  })

  // Regression: in a ~75px-wide tile the footer holds the "N silent" count and a
  // 63px text button; Investigate overflowed the panel and sat under the resize grip.
  // At that width it collapses to an icon, and keeps its accessible name.
  it('collapses Investigate to an icon in the narrowest tiles without losing its accessible name', () => {
    render(
      <PanelShell title="x" result={result.ok({})} onInvestigate={() => {}}>
        {() => null}
      </PanelShell>,
    )
    const investigate = screen.getByRole('button', { name: 'Investigate x' })
    expect(investigate).toHaveAttribute('aria-label', 'Investigate x')
    expect(within(investigate).getByText('Investigate')).toHaveClass('@max-[170px]:hidden')
    expect(investigate).toHaveClass('@max-[170px]:size-[22px]')
  })

  // Regression: the bare count ("● 59") took over at 170px, which is every stat
  // tile, and said nothing about what 59 counted. "59 silent" fits down to about
  // 110px, so the count-only form is now only for the very narrowest.
  it('offers a count-only stale label only for the very narrowest tiles, keeping the full sentence as the tooltip', () => {
    render(
      <PanelShell title="x" result={result.ok({ freshness: makeFreshness({ staleCount: 59, totalCount: 1200 }) })}>
        {() => null}
      </PanelShell>,
    )
    const compact = screen.getByText('59', { selector: 'span.\\@max-\\[110px\\]\\:inline-flex' })
    expect(compact).toHaveAttribute('aria-hidden', 'true')
    expect(compact.closest('p')).toHaveAttribute('title', '59 of 1200 devices have sent nothing for over three reporting intervals. They are excluded from this panel, not drawn as zero.')
    // The "N silent" label steps aside at that width rather than stacking with it.
    expect(screen.getByText('59 silent')).toHaveClass('@max-[110px]:hidden')
  })

  it('renders no stale line at all when every device is reporting', () => {
    render(
      <PanelShell title="x" result={result.ok({ freshness: makeFreshness({ staleCount: 0, totalCount: 40 }) })}>
        {() => null}
      </PanelShell>,
    )
    expect(screen.queryByText(/not reporting/)).toBeNull()
    expect(screen.queryByText(/silent/)).toBeNull()
  })
})

describe('PanelShell — room for the floating actions strip', () => {
  it('keeps the header clear of the strip when actions are given, and uses the full width when not', () => {
    const { rerender } = render(
      <PanelShell title="x" result={result.ok({})} actions={<span>strip</span>}>
        {renderNothing}
      </PanelShell>,
    )
    expect(document.querySelector('header')).toHaveClass('pr-12')

    rerender(
      <PanelShell title="x" result={result.ok({})}>
        {renderNothing}
      </PanelShell>,
    )
    expect(document.querySelector('header')).not.toHaveClass('pr-12')
  })

  it('wears the shared blended card edge, not a flat ring', () => {
    render(
      <PanelShell title="x" result={result.ok({})}>
        {renderNothing}
      </PanelShell>,
    )
    const card = document.querySelector('section')!
    expect(card).toHaveClass('panel-card', 'rounded-[var(--radius-card)]')
    expect(card.className).not.toMatch(/ring-/)
  })
})

describe('PanelShell — AI provenance mark', () => {
  it('marks a prompt-made panel with an accessible "Created with AI" and the prompt as its tooltip', () => {
    render(
      <PanelShell title="Pack temperature" result={result.ok({})} ai={{ prompt: 'pack temperature for the last 6 hours' }}>
        {() => null}
      </PanelShell>,
    )
    const mark = screen.getByText('Created with AI')
    expect(mark.closest('.ai-badge')).toHaveAttribute('title', 'Created with AI from the prompt: “pack temperature for the last 6 hours”')
    // The title is still the heading — the mark sits beside it, not inside it.
    expect(screen.getByRole('heading', { name: 'Pack temperature' })).toBeInTheDocument()
  })

  it('still marks it when the prompt was not kept', () => {
    render(
      <PanelShell title="x" result={result.ok({})} ai={{ prompt: null }}>
        {() => null}
      </PanelShell>,
    )
    expect(screen.getByText('Created with AI').closest('.ai-badge')).toHaveAttribute('title', 'Created with AI')
  })

  it('shows no mark on a panel a person made or the seed supplied', () => {
    render(
      <PanelShell title="x" result={result.ok({})}>
        {() => null}
      </PanelShell>,
    )
    expect(screen.queryByText('Created with AI')).not.toBeInTheDocument()
  })
})

describe('PanelShell — every device silent for the whole window', () => {
  it('reads as stale, with the silent count, never as an empty', () => {
    const silentSince = Date.now() - 3 * 3_600_000
    render(
      <PanelShell
        title="Pack voltage"
        result={result.ok({ series: [], rows: [], freshness: makeFreshness({ stale: true, lastAt: silentSince, staleCount: 400, totalCount: 400 }) })}
      >
        {() => <p>chart body</p>}
      </PanelShell>,
    )
    const badge = screen.getByText(/^stale ·/)
    expect(badge).toBeVisible()
    expect(badge).toHaveTextContent('stale · last data 3h ago')
    expect(screen.getByText('400/400 not reporting')).toBeVisible()
    expect(screen.getByText(/All 400 devices in scope have been silent/)).toBeVisible()
    // Nothing is drawn, and no empty-state copy claims the window simply had no readings.
    expect(screen.queryByText('chart body')).toBeNull()
    expect(screen.queryByText('No readings in this window')).toBeNull()
  })
})

// Regression: a narrow stat tile cut its title to "Peak…", "Motor…", "Controller…",
// which said nothing about which signal the tile showed. A title now wraps to two
// lines there (the full text is still in its tooltip), and only then is shortened.
describe('PanelShell — titles in narrow tiles', () => {
  it('lets a long title wrap onto two lines when the tile is narrow, instead of cutting it to one', () => {
    render(
      <PanelShell title="Controller temperature" result={result.ok({})}>
        {() => null}
      </PanelShell>,
    )
    const title = screen.getByRole('heading', { name: 'Controller temperature' })
    expect(title).toHaveClass('@max-[260px]:line-clamp-2', '@max-[260px]:whitespace-normal')
    expect(title).toHaveAttribute('title', 'Controller temperature')
  })
})
