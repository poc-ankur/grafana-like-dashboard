import { Link, NavLink, Outlet, useNavigate } from 'react-router-dom'
import { CommandPalette } from './CommandPalette'
import { BytebeamLogo } from '../shared/brand/BytebeamLogo'
import { useAuth } from '../features/auth/data/authStore'
import { Icon } from '../shared/ui/Icon'
import { ThemeToggle } from './ThemeToggle'
import { ViewSwitcher } from '../features/dashboards/views/ViewSwitcher'

export function AppShell() {
  const user = useAuth((s) => s.user)
  const logout = useAuth((s) => s.logout)
  const navigate = useNavigate()

  function onLogout() {
    logout()
    navigate('/login', { replace: true })
  }

  return (
    <div className="app-shell">
      {/* Command palette is chrome for the signed-in app, not the login screen. */}
      <CommandPalette />
      <aside className="sidebar" aria-label="Primary navigation">
        <Link className="brand" to="/dashboards" aria-label="Bytebeam — Dashboards">
          <BytebeamLogo height={34} />
        </Link>
        <nav>
          <NavLink
            className={({ isActive }) =>
              isActive ? 'nav-link nav-link-active' : 'nav-link'
            }
            to="/dashboards"
          >
            <Icon name="dashboards" />
            Dashboards
          </NavLink>
          <ViewSwitcher />
        </nav>
        <div className="sidebar-footer">
          {user && (
            <span className="sidebar-user" title={user}>
              Signed in as <strong>{user}</strong>
            </span>
          )}
          <button type="button" className="sidebar-logout" onClick={onLogout}>
            <Icon name="logout" />
            Log out
          </button>
        </div>
      </aside>
      <div className="main-column">
        <header className="topbar">
          <span>Metrics workspace</span>
          <div className="topbar-actions">
            <ThemeToggle />
            <span className="environment-badge">Local demo</span>
          </div>
        </header>
        <main className="main-content" id="main-content">
          <Outlet />
        </main>
      </div>
    </div>
  )
}
