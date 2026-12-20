import { useCallback, useEffect, useState, useSyncExternalStore } from 'react'
import { Link, NavLink, Outlet, useNavigate } from 'react-router-dom'
import { CommandPalette } from './CommandPalette'
import { BytebeamLogo } from '../shared/brand/BytebeamLogo'
import { useAuth } from '../features/auth/data/authStore'
import { Icon } from '../shared/ui/Icon'
import { ThemeToggle } from './ThemeToggle'
import { ViewSwitcher } from '../features/dashboards/views/ViewSwitcher'
import { useUi } from './uiStore'
import { BootScreen } from './BootScreen'
import { useDashboard } from '../features/dashboards/data/dashboardsStore'

// At tablet width the sidebar is a rail whether or not the user collapsed it,
// and there is no room to expand it, so the toggle steps aside there. Mirrors
// the breakpoint the views' own container queries already assume.
const NARROW_QUERY = '(max-width: 1024px)'

// The boot screen stays at least this long: restoring a saved dashboard can take
// a few milliseconds, and a screen that flashes by reads as a glitch, not a load.
const BOOT_MIN_MS = 1100

function useNarrowViewport(): boolean {
  return useSyncExternalStore(
    (notify) => {
      const query = window.matchMedia(NARROW_QUERY)
      query.addEventListener('change', notify)
      return () => query.removeEventListener('change', notify)
    },
    () => window.matchMedia(NARROW_QUERY).matches,
  )
}

export function AppShell() {
  const user = useAuth((s) => s.user)
  const logout = useAuth((s) => s.logout)
  const navigate = useNavigate()
  const collapsed = useUi((s) => s.sidebarCollapsed)
  const toggleSidebar = useUi((s) => s.toggleSidebar)
  const narrow = useNarrowViewport()
  const rail = collapsed || narrow

  // Startup is the shell's job, not any one page's: restoring the saved
  // dashboard has to happen whichever route the user lands on, or a visit to an
  // unknown URL would sit on the boot screen forever.
  const hydrate = useDashboard((s) => s.hydrate)
  const hydrated = useDashboard((s) => s.hydrated)
  useEffect(() => {
    void hydrate()
  }, [hydrate])

  const [minElapsed, setMinElapsed] = useState(false)
  const [booted, setBooted] = useState(false)
  useEffect(() => {
    const timer = window.setTimeout(() => setMinElapsed(true), BOOT_MIN_MS)
    return () => window.clearTimeout(timer)
  }, [])
  const onBootGone = useCallback(() => setBooted(true), [])

  function onLogout() {
    logout()
    navigate('/login', { replace: true })
  }

  return (
    <>
      {!booted && (
        <BootScreen
          leaving={hydrated && minElapsed}
          onGone={onBootGone}
          status={hydrated ? 'Reading the latest fleet telemetry…' : 'Restoring your saved dashboard…'}
        />
      )}
      <div className={rail ? 'app-shell is-rail' : 'app-shell'} inert={!booted}>
        {/* Command palette is chrome for the signed-in app, not the login screen. */}
        <CommandPalette />
        <aside className="sidebar" aria-label="Primary navigation">
          <Link className="brand" to="/dashboards" aria-label="BytePrism — Dashboards">
            <span className="brand-logo">
              <BytebeamLogo height={34} />
            </span>
          </Link>
          <nav aria-label="Dashboards">
            <p className="nav-caption">Metrics workspace</p>
            <NavLink
              className={({ isActive }) =>
                isActive ? 'nav-link nav-link-active' : 'nav-link'
              }
              to="/dashboards"
            >
              <Icon name="dashboards" />
              <span className="rail-label">Dashboards</span>
            </NavLink>
            <ViewSwitcher />
          </nav>
          <div className="sidebar-footer">
            {!narrow && (
              <button
                type="button"
                className="shell-button sidebar-toggle"
                onClick={toggleSidebar}
                aria-label={collapsed ? 'Expand navigation' : 'Collapse navigation'}
                title={collapsed ? 'Expand navigation' : 'Collapse navigation'}
              >
                <Icon name={collapsed ? 'expandNav' : 'collapseNav'} />
                <span className="rail-label" aria-hidden="true">
                  Collapse
                </span>
              </button>
            )}
            {user && (
              <span className="sidebar-user" title={user}>
                Signed in as <strong>{user}</strong>
              </span>
            )}
            <div className="sidebar-actions">
              <ThemeToggle />
              <button type="button" className="shell-button" onClick={onLogout} title="Log out">
                <Icon name="logout" />
                <span className="rail-label">Log out</span>
              </button>
            </div>
            <span className="environment-badge">Local demo</span>
          </div>
        </aside>
        <div className="main-column">
          <main className="main-content" id="main-content">
            <Outlet />
          </main>
        </div>
      </div>
    </>
  )
}
