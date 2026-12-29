import { lazy, Suspense, useEffect, type ReactElement } from 'react'
import { BrowserRouter, Navigate, Route, Routes, useLocation } from 'react-router-dom'
import { LoginPage } from '../features/auth/pages/LoginPage'
// Not lazy, though small: while a chunk loaded the dashboard would stay mounted,
// and its URL sync would pull the address back to itself.
import { ChangePasswordPage } from '../features/auth/pages/ChangePasswordPage'
import { ChoosePasswordPage } from '../features/auth/pages/ChoosePasswordPage'
import { UsersPage } from '../features/auth/pages/UsersPage'
import { useAuth } from '../features/auth/data/authStore'
import { ErrorBoundary } from './ErrorBoundary'
import { NotFoundPage } from './NotFoundPage'
import { CatalogGate, Unreachable } from './CatalogGate'
import { ensureCatalog } from './ensureCatalog'

/** Gates everything behind sign-in; an unauthenticated visit is sent to /login
 *  with the attempted location, so sign-in returns the user there. */
function RequireAuth({ children }: { children: ReactElement }) {
  const user = useAuth((s) => s.user)
  const status = useAuth((s) => s.status)
  const restore = useAuth((s) => s.restore)
  const mustChange = useAuth((s) => s.mustChange)
  const problem = useAuth((s) => s.problem)
  const location = useLocation()

  // Who this is has to be known before deciding whether to send them away.
  if (status === 'checking' && !user) return <div role="status" aria-label="Loading BytePrism" className="min-h-screen bg-canvas" />
  if (status === 'unreachable' && !user) return <Unreachable what="your account" error={problem} onRetry={() => void restore()} />
  if (!user) {
    return <Navigate to="/login" replace state={{ from: location.pathname + location.search }} />
  }
  // In place of every page, so no address leads around it.
  if (mustChange) return <ChoosePasswordPage />
  return <CatalogGate>{children}</CatalogGate>
}

// The app shell and the dashboard (charts, drag-and-drop, the editor, the schema
// library behind the saved dashboard) are most of the app's weight, and the
// sign-in page needs none of it. Each loads as its own chunk, so a visitor at
// /login downloads only what they can see.
const loadShell = () => import('./AppShell')
const loadDashboard = () => import('../features/dashboards/pages/DashboardPage')
const AppShell = lazy(() => loadShell().then((m) => ({ default: m.AppShell })))
const DashboardPage = lazy(() => loadDashboard().then((m) => ({ default: m.DashboardPage })))

/** Fetch both chunks once the first screen has painted and the browser is idle,
 *  so signing in does not wait on a download. */
function usePreloadAfterSignInPage() {
  useEffect(() => {
    const idle = window.requestIdleCallback ?? ((cb: () => void) => window.setTimeout(cb, 1500))
    const handle = idle(() => {
      // Catalog first: these modules build starter dashboards from it.
      ensureCatalog().then(
        () => Promise.all([loadShell(), loadDashboard()]),
        () => {},
      )
    })
    return () => (window.cancelIdleCallback ?? window.clearTimeout)(handle as number)
  }, [])
}

export default function App() {
  usePreloadAfterSignInPage()
  const restore = useAuth((s) => s.restore)
  useEffect(() => {
    void restore()
  }, [restore])
  return (
    // Outermost, so a crash in any screen (or in the router itself) lands on the
    // error page instead of a blank white window.
    <ErrorBoundary>
      {/* Not transitions: React lets any other update go before one, and a board
          still loading has a steady supply. A click on Password then changed the
          address and left the dashboard on screen, for over 40s on a slow machine. */}
      <BrowserRouter useTransitions={false}>
        <Routes>
          <Route path="/login" element={<LoginPage />} />
          <Route
            element={
              <RequireAuth>
                {/* Same name as the boot screen's status, so the hand-off from
                    "chunk loading" to "workspace restoring" reads as one state. */}
                <Suspense fallback={<div role="status" aria-label="Loading BytePrism" className="min-h-screen bg-canvas" />}>
                  <AppShell />
                </Suspense>
              </RequireAuth>
            }
          >
            <Route index element={<Navigate to="/dashboards" replace />} />
            <Route
              path="/dashboards"
              element={
                <Suspense fallback={<p role="status" className="py-10 text-center text-[13px] text-muted">Loading the dashboard…</p>}>
                  <DashboardPage />
                </Suspense>
              }
            />
            <Route path="/account/password" element={<ChangePasswordPage />} />
            <Route path="/users" element={<UsersPage />} />
            <Route path="*" element={<NotFoundPage />} />
          </Route>
        </Routes>
      </BrowserRouter>
    </ErrorBoundary>
  )
}
