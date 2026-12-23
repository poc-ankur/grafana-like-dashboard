import { lazy, Suspense, useEffect, type ReactElement } from 'react'
import { BrowserRouter, Navigate, Route, Routes, useLocation } from 'react-router-dom'
import { LoginPage } from '../features/auth/pages/LoginPage'
import { useAuth } from '../features/auth/data/authStore'
import { ErrorBoundary } from './ErrorBoundary'
import { NotFoundPage } from './NotFoundPage'

/** Gates everything behind sign-in; an unauthenticated visit is sent to /login
 *  with the attempted location, so sign-in returns the user there. */
function RequireAuth({ children }: { children: ReactElement }) {
  const user = useAuth((s) => s.user)
  const location = useLocation()

  if (!user) {
    return <Navigate to="/login" replace state={{ from: location.pathname + location.search }} />
  }
  return children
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
      void loadShell()
      void loadDashboard()
    })
    return () => (window.cancelIdleCallback ?? window.clearTimeout)(handle as number)
  }, [])
}

export default function App() {
  usePreloadAfterSignInPage()
  return (
    // Outermost, so a crash in any screen (or in the router itself) lands on the
    // error page instead of a blank white window.
    <ErrorBoundary>
      <BrowserRouter>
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
            <Route path="*" element={<NotFoundPage />} />
          </Route>
        </Routes>
      </BrowserRouter>
    </ErrorBoundary>
  )
}
