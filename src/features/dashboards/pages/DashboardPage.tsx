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
import { PanelEditor } from './PanelEditor'
import { useDashboard } from '../data/dashboardsStore'
import { useScope } from '../../scope/data/scopeStore'
import { useUi } from '../../../app/uiStore'
import { DASH_VIEW_PAGES } from '../views'
import { Icon } from '../../../shared/ui/Icon'
import { snapshot, startMeasuring, type PerfSnapshot } from '../../../shared/perf'

function LiveTicker() {
  const live = useScope((s) => s.live)
  const bump = useScope((s) => s.bump)

  useEffect(() => {
    if (!live) return
    const id = window.setInterval(bump, 5000)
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
      {panelCount} panels · frame p50 {perf.frameP50}ms · p95{' '}
      <span className={budget ? 'text-ok-ink' : 'text-warn-ink'}>{perf.frameP95}ms</span> · query p95 {perf.queryP95}ms ·{' '}
      {perf.longTasks} long tasks
    </p>
  )
}

/** Share copies the current URL (scope, range and view all live in it);
 *  Add panel hands focus to the ask bar, the fast route to a panel. */
function HeaderActions() {
  const [copied, setCopied] = useState(false)
  const pill =
    'min-h-[36px] rounded-full border border-line-strong bg-surface px-4 text-[13px] text-ink hover:bg-sunken'
  return (
    <div className="flex items-center gap-2">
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
      <button
        type="button"
        className="min-h-[36px] rounded-full bg-accent px-4 text-[13px] font-medium text-accent-ink hover:opacity-90"
        aria-label="New panel"
        onClick={() => document.getElementById('ask')?.focus()}
      >
        <Icon name="add" className="mr-1.5 text-[11px]" />
        Add panel
      </button>
    </div>
  )
}

export function DashboardPage() {
  const hydrate = useDashboard((s) => s.hydrate)
  const hydrated = useDashboard((s) => s.hydrated)
  const dashboardName = useDashboard((s) => s.dashboard.name)
  const dashView = useUi((s) => s.dashView)
  const live = useScope((s) => s.live)
  useUrlSync()
  useDashViewUrlSync()

  useEffect(() => {
    void hydrate()
  }, [hydrate])

  const ActiveView = DASH_VIEW_PAGES[dashView]

  return (
    <div className="min-h-full bg-canvas text-ink" data-dash-view={dashView}>
      <LiveTicker />

      <a
        href="#dashboard"
        className="sr-only focus:not-sr-only focus:absolute focus:top-2 focus:left-2 focus:z-50 focus:rounded focus:bg-accent focus:px-3 focus:py-2 focus:text-accent-ink"
      >
        Skip to dashboard
      </a>

      <header className="flex flex-wrap items-end gap-x-3 gap-y-2 px-5 pt-5 pb-3">
        <div className="min-w-0">
          <p className="font-mono text-[12px] text-muted">
            Dashboards <span aria-hidden="true">/</span> {dashboardName} <span aria-hidden="true">/</span>{' '}
            <span className="capitalize">{dashView}</span>
          </p>
          <div className="mt-1 flex items-center gap-3">
            <h1 className="text-[28px] font-medium leading-none tracking-[-0.02em]">BytePrism</h1>
            <span
              className={
                'inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 font-mono text-[11px] ' +
                (live ? 'bg-sunken text-ink' : 'bg-sunken text-muted')
              }
            >
              <Icon name="dot" className={'text-[7px] ' + (live ? 'text-ok' : 'text-muted')} />
              {live ? 'Live · 5s' : 'Paused'}
            </span>
          </div>
        </div>
        <span className="flex-1" />
        <p className="hidden font-mono text-[12px] text-muted lg:block">
          <kbd className="rounded border border-line px-1 py-0.5">Ctrl</kbd>
          <span className="mx-0.5">+</span>
          <kbd className="rounded border border-line px-1 py-0.5">K</kbd> for commands
        </p>
        <HeaderActions />
      </header>

      <ScopeBar />

      <div className="px-5 pt-4">
        <AskBar />
      </div>

      <main id="dashboard" className="p-5">
        {hydrated ? (
          <ActiveView />
        ) : (
          <p className="py-10 text-center text-[13px] text-muted">Restoring your dashboard…</p>
        )}
      </main>

      <PanelEditor />

      <footer className="flex flex-wrap items-center justify-between gap-3 border-t border-line px-5 py-4 text-[12px] text-muted">
        <p className="max-w-[70ch] leading-relaxed">
          Telemetry is generated deterministically in a Worker — the same window always returns the same numbers, and
          nothing is persisted. Devices that stop reporting are excluded from aggregates and labelled, never drawn as
          live.
        </p>
        <PerfReadout />
      </footer>
    </div>
  )
}
