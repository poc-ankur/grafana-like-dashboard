/**
 * Unknown-URL page, shown inside the app shell so the sidebar is still there to
 * navigate away from it. The visual and the copy live in ErrorPage.
 */

import { Link, useLocation } from "react-router-dom";
import { ErrorPage, errorPrimaryClass, errorSecondaryClass } from "./ErrorPage";

export function NotFoundPage() {
  const { pathname } = useLocation();
  return (
    <ErrorPage
      kind="not-found"
      path={pathname}
      primary={
        <Link to="/dashboards" className={errorPrimaryClass}>
          Back to dashboards
        </Link>
      }
      secondary={
        <button type="button" className={errorSecondaryClass} onClick={() => window.history.back()}>
          Go back
        </button>
      }
    />
  );
}
