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
  )
}
