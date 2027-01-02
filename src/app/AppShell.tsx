import { useCallback, useEffect, useState } from 'react'
import { BrowserImportOffer } from '../features/dashboards/pages/BrowserImportOffer'
import { SessionDialog } from '../features/auth/pages/SessionDialog'
import { SessionWatch } from '../features/auth/pages/SessionWatch'
import { Unreachable } from './CatalogGate'
import { ErrorToast } from './ErrorToast'
import { syncPreferences } from './preferencesSync'
import { Link, NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom'
import { CommandPalette } from './CommandPalette'
import { HelpHost, HELP_OVERLAY_QUERY } from './HelpHost'
import { GuideHost } from './GuideHost'
import { GuideAssist } from './GuideAssist'
import { useGuide } from './guideStore'
import { BytebeamLogo } from '../shared/brand/BytebeamLogo'
import { useAuth } from '../features/auth/data/authStore'
import { Icon } from '../shared/ui/Icon'
import { useMediaQuery } from '../shared/ui/useMediaQuery'
import { ThemeToggle } from './ThemeToggle'
import { ViewSwitcher } from '../features/dashboards/views/ViewSwitcher'
import { useNavDrawer } from './useNavDrawer'
import { useUi } from './uiStore'
import { BootScreen } from './BootScreen'
import { useDashboard } from '../features/dashboards/data/dashboardsStore'

// At tablet width the sidebar is a rail whether or not the user collapsed it,
// and there is no room to expand it, so the toggle steps aside there. Mirrors
// the breakpoint the views' own container queries already assume.
const NARROW_QUERY = '(max-width: 1024px)'
// With the assistant docked, a full sidebar leaves the panel grid too little
// room at these widths: tile titles are cut short, and under 640px it stacks panels.
const CROWDED_QUERY = '(max-width: 1599px)'

// The boot screen stays at least this long: restoring a saved dashboard can take
// a few milliseconds, and a screen that flashes by reads as a glitch, not a load.
const BOOT_MIN_MS = 1100

/** A fresh page, so nothing of an ended workspace stays in memory. */
const startOver = (path: string) => window.location.assign(path)

export function AppShell() {
  const user = useAuth((s) => s.user)
  const logout = useAuth((s) => s.logout)
  const admin = useAuth((s) => s.admin)
  const navigate = useNavigate()
  const { pathname } = useLocation()
  const { phone, open: menuOpen, show: openMenu, close: closeMenu, drawer, menuButton, closeButton, dialogProps } = useNavDrawer()
  const collapsed = useUi((s) => s.sidebarCollapsed)
  const toggleSidebar = useUi((s) => s.toggleSidebar)
  const assistantOpen = useUi((s) => s.assistantOpen)
  const closeAssistant = useUi((s) => s.closeAssistant)
  const helpOpen = useGuide((s) => s.helpOpen)
  const openHelp = useGuide((s) => s.openHelp)
  const closeHelp = useGuide((s) => s.closeHelp)
  const overlay = useMediaQuery(HELP_OVERLAY_QUERY)
  const helpDocked = !overlay && helpOpen
  const crowded = useMediaQuery(CROWDED_QUERY) && (assistantOpen || helpDocked)
  const narrow = useMediaQuery(NARROW_QUERY) || crowded
  const rail = !phone && (collapsed || narrow)

  // Startup is the shell's job, not any one page's: restoring the saved
  // dashboard has to happen whichever route the user lands on, or a visit to an
  // unknown URL would sit on the boot screen forever.
  const hydrate = useDashboard((s) => s.hydrate)
  const hydrated = useDashboard((s) => s.hydrated)
  const loadFailed = useDashboard((s) => s.loadFailed)
  const loadError = useDashboard((s) => s.loadError)
  const guest = useAuth((s) => s.guest)
  useEffect(() => {
    void hydrate()
  }, [hydrate])
  useEffect(() => syncPreferences(), [])

  const [minElapsed, setMinElapsed] = useState(false)
  const [booted, setBooted] = useState(false)
  useEffect(() => {
    const timer = window.setTimeout(() => setMinElapsed(true), BOOT_MIN_MS)
    return () => window.clearTimeout(timer)
  }, [])
  const onBootGone = useCallback(() => setBooted(true), [])

  const [signOutFailed, setSignOutFailed] = useState(false)

  function onLogout() {
    closeAssistant()
    closeHelp()
    setSignOutFailed(false)
    void logout().then((done) => {
      // Saying nothing would leave the next person at this computer signed in.
      if (!done) return setSignOutFailed(true)
      navigate('/login', { replace: true })
      // A fresh page, so nothing of this user's stays in memory for the next.
      window.location.reload()
    })
  }

  // A starter board in place of the saved one would look like the work had gone.
  if (loadFailed) {
    return (
      <>
        <SessionDialog onSignedIn={() => void hydrate()} onStartOver={startOver} />
        <Unreachable what="your saved dashboards" error={loadError} onRetry={() => void hydrate()} />
      </>
    )
  }

  return (
    <>
      <SessionDialog onSignedIn={() => {}} onStartOver={startOver} />
      <ErrorToast />
      <SessionWatch />
      {!booted && (
        <BootScreen
          leaving={hydrated && minElapsed}
          onGone={onBootGone}
          status={hydrated ? 'Reading the latest fleet telemetry…' : 'Restoring your saved dashboard…'}
        />
      )}
      <div className={'app-shell' + (rail ? ' is-rail' : '') + (phone ? ' is-phone' : '') + (helpDocked ? ' has-help' : '')} inert={!booted}>
        {/* Command palette is chrome for the signed-in app, not the login screen. */}
        <CommandPalette />
        <div ref={drawer} className={'nav-drawer' + (menuOpen ? ' is-open' : '')} {...dialogProps}>
        <aside className="sidebar" aria-label="Primary navigation">
          {phone && (
            <button ref={closeButton} type="button" className="shell-button nav-drawer-close" onClick={closeMenu} aria-label="Close menu">
              <Icon name="close" />
              <span aria-hidden="true">Close</span>
            </button>
          )}
          <Link className="brand" to="/dashboards" onClick={closeMenu} aria-label="BytePrism — Dashboards">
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
              onClick={closeMenu}
            >
              <Icon name="dashboards" />
              <span className="rail-label">Dashboards</span>
            </NavLink>
            <ViewSwitcher onPick={closeMenu} />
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
              <button
                type="button"
                className="shell-button"
                aria-expanded={helpOpen}
                title="Help"
                onClick={() => {
                  closeMenu()
                  if (helpOpen) closeHelp()
                  else openHelp()
                }}
              >
                <Icon name="help" />
                <span className="rail-label">Help</span>
              </button>
              <ThemeToggle />
              {!guest && (
                <Link className="shell-button" to="/account/password" onClick={closeMenu} title="Change password">
                  <Icon name="password" />
                  <span className="rail-label">Password</span>
                </Link>
              )}
              {admin && (
                <Link className="shell-button" to="/users" onClick={closeMenu} title="Users">
                  <Icon name="users" />
                  <span className="rail-label">Users</span>
                </Link>
              )}
              <button type="button" className="shell-button" onClick={onLogout} title="Log out">
                <Icon name="logout" />
                <span className="rail-label">Log out</span>
              </button>
            </div>
            {signOutFailed && (
              <p role="alert" className="text-[12px] text-crit-ink">
                Could not sign out. You are still signed in; try again.
              </p>
            )}
            <span className="environment-badge">Demo data</span>
          </div>
        </aside>
        </div>
        <HelpHost />
        <GuideHost overlay={overlay} />
        <GuideAssist overlay={overlay} />
        <div className="main-column" inert={menuOpen}>
          {phone && (
            // The chat covers this bar on a phone, so focus must not land under it.
            <div className="phone-bar" inert={assistantOpen && pathname.startsWith('/dashboards')}>
              <button ref={menuButton} type="button" className="shell-button" onClick={openMenu} aria-haspopup="dialog" aria-expanded={menuOpen}>
                <Icon name="menu" />
                Menu
              </button>
              <BytebeamLogo height={26} />
            </div>
          )}
          <main className="main-content" id="main-content">
            {!guest && <BrowserImportOffer />}
            <Outlet />
          </main>
        </div>
      </div>
    </>
  )
}
