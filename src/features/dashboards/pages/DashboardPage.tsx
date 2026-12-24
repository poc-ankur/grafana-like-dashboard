/**
 * Dashboard page.
 *
 * The whole dashboard experience: header, scope bar, ask bar, the panel grid
 * and the panel editor. Rendered by the app shell's routed outlet.
 *
 * The live ticker is a single interval for the whole page, not one per panel —
 * twenty timers is the obvious implementation and the wrong one. Performance
 * measurement runs alongside it so the numbers in the footer are this
 * session's, not a claim from a README.
 */

import { useEffect, useState } from 'react'
import { ScopeBar } from '../../scope/pages/ScopeBar'
import { useUrlSync } from '../../scope/useUrlSync'
import { useDashViewUrlSync } from '../../../app/useDashViewUrlSync'
import { AskBar } from '../../ai/pages/AskBar'
import { AssistantHost } from './AssistantHost'
import { PanelEditor } from './PanelEditor'
import { DashboardNotice } from './DashboardNotice'
import { TipToast } from '../../../app/TipToast'
import { Welcome } from '../../../app/Welcome'
import { helpTarget } from '../../../shared/help/targets'
import { UndoToast } from './UndoToast'
import { DashboardSwitcher } from './DashboardSwitcher'
import { useOpenDashboardProject } from './useOpenDashboardProject'
import { useDashboard } from '../data/dashboardsStore'
import { useScope } from '../../../shared/scope/scopeStore'
import { useUi } from '../../../app/uiStore'
import { SHOW_SHARE } from '../../../app/featureFlags'
import { DASH_VIEW_PAGES } from '../views'
import { Icon } from '../../../shared/ui/Icon'
import { useMediaQuery } from '../../../shared/ui/useMediaQuery'
import { busyQueryCount } from '../../../shared/query/queryClient'
import { snapshot, startMeasuring, type PerfSnapshot } from '../../../shared/perf'

function LiveTicker() {
  const live = useScope((s) => s.live)
  const bump = useScope((s) => s.bump)

  // Refresh the clock as the dashboard opens. `now` was last set when the store
  // loaded or the user last changed scope, which after a while on the sign-in
  // page can be minutes old; without this the first windows would end in the past.
  useEffect(() => {
    bump()
  }, [bump])

  useEffect(() => {
    if (!live) return
    // A tick moves every panel's query window, which aborts and re-queues what
    // has not been answered. If the board is still loading (a slow machine, a
    // busy server) that cancels the queries at the back of the line before they
    // get a turn, and they never load. So a tick is skipped while any query is
    // outstanding, and the next one lands once things are idle.
    const id = window.setInterval(() => {
      if (busyQueryCount() === 0) bump()
    }, 5000)
    return () => window.clearInterval(id)
  }, [live, bump])

  return null
}

function PerfReadout() {
  const [perf, setPerf] = useState<PerfSnapshot | null>(null)
  const panelCount = useDashboard((s) => s.dashboard.panels.length)

  useEffect(() => {
    const stop = startMeasuring()
    const id = window.setInterval(() => setPerf(snapshot()), 2000)
    return () => {
      stop()
      window.clearInterval(id)
    }
  }, [])

  if (!perf || perf.samples < 20) return null

  const budget = perf.frameP95 <= 16.7

  return (
    <p className="font-mono text-[12px] text-muted">
      {panelCount} panels · typical screen update {perf.frameP50}ms · slowest 5%{' '}
      <span className={budget ? 'text-ok-ink' : 'text-warn-ink'}>{perf.frameP95}ms</span> · slowest 5% of data loads {perf.queryP95}ms ·{' '}
      {perf.longTasks} freezes
    </p>
  )
}

/** Share copies the current URL (scope, range and view all live in it);
 *  Assistant opens the side chat where it left off; New panel opens it ready
 *  for a new one. They sit in the sticky bar, so both stay in reach. */
function HeaderActions() {
  const [copied, setCopied] = useState(false)
  const assistantOpen = useUi((s) => s.assistantOpen)
  const openAssistant = useUi((s) => s.openAssistant)
  const closeAssistant = useUi((s) => s.closeAssistant)
  const pill =
    'min-h-[var(--control-height)] rounded-[var(--radius-control)] border border-line-strong bg-surface px-3.5 text-[13px] text-ink hover:bg-sunken'
  return (
    <div className="flex items-center gap-2">
      {/* Hidden for now (SHOW_SHARE in app/featureFlags.ts); set it to true to bring it back. */}
      {SHOW_SHARE && (
        <button
          type="button"
          className={pill}
          onClick={() => {
            void navigator.clipboard.writeText(window.location.href).then(() => {
              setCopied(true)
              window.setTimeout(() => setCopied(false), 2000)
            })
          }}
        >
          <Icon name="share" className="mr-1.5 text-[12px]" />
          {copied ? 'Copied' : 'Share'}
        </button>
      )}
      <button
        type="button"
        {...helpTarget('assistant')}
        className={pill}
        aria-expanded={assistantOpen}
        onClick={() => (assistantOpen ? closeAssistant() : openAssistant())}
      >
        <Icon name="sparkle" className="mr-1.5 text-[12px]" />
        Assistant
      </button>
      <button
        type="button"
        {...helpTarget('new-panel')}
        className="min-h-[var(--control-height)] rounded-[var(--radius-control)] bg-accent px-3.5 text-[13px] font-medium text-accent-ink hover:opacity-90"
        onClick={() => openAssistant({ newPanel: true })}
      >
        <Icon name="add" className="mr-1.5 text-[12px]" />
        New panel
      </button>
    </div>
  )
}

export function DashboardPage() {
  const hydrated = useDashboard((s) => s.hydrated)
  const dashboardName = useDashboard((s) => s.dashboard.name)
  const dashboardDescription = useDashboard((s) => s.dashboard.description)
  const dashView = useUi((s) => s.dashView)
  const editing = useDashboard((s) => s.editingPanelId !== null)
  const assistantOpen = useUi((s) => s.assistantOpen)
  // Under this width a docked chat would squeeze the grid below the 640px it
  // needs to stay a grid, so the chat covers the page instead.
  const overlay = useMediaQuery('(max-width: 1179px)')
  const full = useUi((s) => s.assistantExpanded) && assistantOpen && !overlay
  const docked = assistantOpen && !overlay && !full
  useUrlSync()
  useDashViewUrlSync()
  useOpenDashboardProject()

  const ActiveView = DASH_VIEW_PAGES[dashView]

  return (
    // While the editor sheet is open the page keeps clear of it (md and up: below
    // that the editor is a bottom sheet instead, so the page gets room beneath
    // it to scroll the panel being edited up into view). The 360px matches the
    // sheet's width in PanelEditor; the grid measures itself, so it reflows into
    // the free area and no panel ever sits under the sheet.
    <>
    <div
      className={'min-h-full bg-canvas text-ink' + (docked ? ' pr-[380px]' : editing ? ' md:pr-[360px] max-md:pb-[92svh]' : '')}
      data-dash-view={dashView}
      // Behind a chat that covers it, the page is out of reach as well as sight.
      inert={(full || (assistantOpen && overlay)) && !editing}
    >
      <LiveTicker />

      <a
        href="#dashboard"
        className="sr-only focus:not-sr-only focus:absolute focus:top-2 focus:left-2 focus:z-50 focus:rounded focus:bg-accent focus:px-3 focus:py-2 focus:text-accent-ink"
      >
        Skip to dashboard
      </a>

      {/* The H1 is the dashboard's own name; the product name lives in the
          sidebar logo. The view style is chosen in the sidebar, so it is not
          repeated here as a fake breadcrumb segment. */}
      <header className="flex flex-wrap items-end gap-x-3 gap-y-1 px-5 pt-5 pb-3">
        <div className="min-w-0">
          <p className="text-[12px] font-medium text-muted">Dashboards</p>
          <h1 className="mt-0.5 text-[24px] leading-tight font-semibold tracking-[-0.01em]">{dashboardName}</h1>
          {dashboardDescription && <p className="mt-1 max-w-[80ch] text-[13px] text-muted">{dashboardDescription}</p>}
        </div>
        <DashboardSwitcher />
        <span className="flex-1" />
        <p className="hidden text-[12px] text-muted lg:block">
          <kbd className="rounded border border-line px-1 py-0.5 font-mono">Ctrl</kbd>
          <span className="mx-0.5">+</span>
          <kbd className="rounded border border-line px-1 py-0.5 font-mono">K</kbd> for commands
        </p>
      </header>

      <ScopeBar actions={<HeaderActions />} />

      <DashboardNotice />

      <Welcome />

      {!assistantOpen && (
        <div className="px-5 pt-4">
          <AskBar />
        </div>
      )}

      <main id="dashboard" className="p-5">
        {/* Not drawn behind the full view: panels nobody can see would go on
            asking for data every few seconds, ahead of the answers. */}
        {full ? null : hydrated ? (
          <ActiveView />
        ) : (
          <p className="py-10 text-center text-[13px] text-muted">Restoring your dashboard…</p>
        )}
      </main>

      <PanelEditor />

      <footer className="flex flex-wrap items-center justify-between gap-3 border-t border-line px-5 py-4 text-[12px] text-muted">
        <p className="max-w-[70ch] leading-relaxed">
          This is demo data, made in your browser. The same time window always shows the same numbers, and no
          readings are saved. Devices that stop reporting are labelled and left out of totals, never shown as live.
        </p>
        <PerfReadout />
      </footer>
    </div>
    {/* Outside the page's own element, so the view's accent is named again. */}
    <div data-dash-view={dashView}>
      <UndoToast />
      <TipToast />
    </div>
    <AssistantHost overlay={overlay} />
    </>
  )
}
