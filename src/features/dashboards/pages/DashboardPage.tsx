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
import { ProjectNote } from '../../scope/pages/ProjectNote'
import { useUrlSync } from '../../scope/useUrlSync'
import { useDashViewUrlSync } from '../../../app/useDashViewUrlSync'
import { AskBar } from '../../ai/pages/AskBar'
import { AssistantHost } from './AssistantHost'
import { PanelEditor } from './PanelEditor'
import { DashboardNotice } from './DashboardNotice'
import { oldestStuck, useRefreshHealth } from '../../../shared/query/refreshHealth'
import { clockHM } from '../../../shared/time'
import { TipToast } from '../../../app/TipToast'
import { Welcome } from '../../../app/Welcome'
import { helpTarget } from '../../../shared/help/targets'
import { UndoToast } from './UndoToast'
import { DashboardSwitcher } from './DashboardSwitcher'
import { useOpenDashboardProject } from './useOpenDashboardProject'
import { useDashboard } from '../data/dashboardsStore'
import { useScope } from '../../../shared/scope/scopeStore'
import { getFleet } from '../../../shared/catalog/fleet'
import { useUi } from '../../../app/uiStore'
import { SHOW_SHARE } from '../../../app/featureFlags'
import { DASH_VIEW_PAGES } from '../views'
import { Icon } from '../../../shared/ui/Icon'
import { useMediaQuery } from '../../../shared/ui/useMediaQuery'
import { busyQueryCount } from '../../../shared/query/queryClient'
import { snapshot, startMeasuring, type PerfSnapshot } from '../../../shared/perf'

/** How often live data is asked for again. */
const REFRESH_MS = 30_000

function RefreshNotice() {
  const dataFrom = useRefreshHealth(oldestStuck)
  if (dataFrom === null) return null
  return (
    <div className="px-5 pt-4">
      <p role="alert" className="rounded-[var(--radius-control)] border border-line-strong bg-warn/15 px-3.5 py-2.5 text-[13px] text-ink">
        <Icon name="error" className="mr-2 text-[13px] text-warn-ink" />
        Couldn’t refresh. Some figures show data from {clockHM(dataFrom)}.
      </p>
    </div>
  )
}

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
    // A hidden tab asks for nothing, which is most of what keeps a free plan
    // free, and catches up the moment it is looked at again.
    const refresh = () => {
      if (!document.hidden && busyQueryCount() === 0) bump()
    }
    const id = window.setInterval(refresh, REFRESH_MS)
    document.addEventListener('visibilitychange', refresh)
    return () => {
      window.clearInterval(id)
      document.removeEventListener('visibilitychange', refresh)
    }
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

const COMMAND_KEY = /Mac|iPhone|iPad/.test(navigator.userAgent) ? '⌘' : 'Ctrl'

/** The command list, for a hand on the mouse or the screen as well as the keyboard. */
function CommandsButton() {
  const setPaletteOpen = useUi((s) => s.setPaletteOpen)
  return (
    <button
      type="button"
      onClick={() => setPaletteOpen(true)}
      title="Search commands, dashboards and fleets"
      className="inline-flex min-h-[var(--control-height)] min-w-[var(--control-height)] shrink-0 items-center justify-center gap-2 rounded-[var(--radius-control)] border border-line-strong bg-surface text-[13px] text-ink hover:bg-sunken sm:px-3"
    >
      <Icon name="search" className="text-[12px]" />
      <span className="max-sm:sr-only">Commands</span>
      <kbd aria-hidden="true" className="hidden rounded border border-line px-1 font-mono text-[12px] text-muted lg:inline pointer-coarse:hidden">
        {COMMAND_KEY} K
      </kbd>
    </button>
  )
}

/** The dashboard's own description, which is written about the project it was
 *  built for. Read against another one it would be false ("a two-wheeler project"
 *  over trucks), so then this says which project is really on show. */
function DashboardAbout() {
  const description = useDashboard((s) => s.dashboard.description)
  const builtFor = getFleet(useDashboard((s) => s.dashboard.projectId) ?? '')
  const showing = getFleet(useScope((s) => s.fleetId))
  const text = builtFor && showing && builtFor.id !== showing.id ? `Built for ${builtFor.name}. Now showing ${showing.name}.` : description
  return text ? <p className="max-w-[80ch] text-[13px] text-muted">{text}</p> : null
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
        aria-label="Assistant"
        title={assistantOpen ? 'Close the assistant' : 'Open the assistant'}
        className={
          'min-h-[var(--control-height)] min-w-[var(--control-height)] rounded-[var(--radius-control)] border text-[14px] ' +
          (assistantOpen ? 'border-accent-mark bg-accent-weak text-accent-text' : 'border-line-strong bg-surface text-ink hover:bg-sunken')
        }
        aria-expanded={assistantOpen}
        onClick={() => (assistantOpen ? closeAssistant() : openAssistant())}
      >
        <Icon name="sparkle" />
      </button>
      <button
        type="button"
        {...helpTarget('new-panel')}
        className={`${pill} font-medium whitespace-nowrap max-sm:px-2`}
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
      <header className="flex items-start gap-3 px-5 pt-3 pb-1.5">
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-x-4 gap-y-1 max-sm:pb-1">
            <DashboardSwitcher />
            <ProjectNote />
          </div>
          <DashboardAbout />
        </div>
        <CommandsButton />
      </header>

      <ScopeBar actions={<HeaderActions />} />

      <DashboardNotice />
      <RefreshNotice />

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
