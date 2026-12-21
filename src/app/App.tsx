import type { ReactElement } from 'react'
import { BrowserRouter, Navigate, Route, Routes, useLocation } from 'react-router-dom'
import { AppShell } from './AppShell'
import { DashboardPage } from '../features/dashboards/pages/DashboardPage'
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

export default function App() {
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
                <AppShell />
              </RequireAuth>
            }
          >
            <Route index element={<Navigate to="/dashboards" replace />} />
            <Route path="/dashboards" element={<DashboardPage />} />
            <Route path="*" element={<NotFoundPage />} />
          </Route>
        </Routes>
      </BrowserRouter>
    </ErrorBoundary>
  )
}
