/** Brings the dashboard on screen. Choosing a view or a dashboard from another
 *  page would otherwise change something nobody can see. */

import { useCallback } from 'react'
import { useLocation, useNavigate } from 'react-router-dom'

export function useShowDashboard(): () => void {
  const navigate = useNavigate()
  const { pathname } = useLocation()
  return useCallback(() => {
    // Already there: the address, with its filters, is left alone.
    if (pathname !== '/dashboards') navigate('/dashboards')
  }, [navigate, pathname])
}
