/**
 * Catches a render crash anywhere below it and shows the ErrorPage instead of
 * a blank white screen. React only supports this as a class component.
 *
 * It sits outside the router, so the actions are plain links and a reload:
 * after a crash a full reload is the honest recovery, and sign-in survives it
 * (the auth store reads localStorage or sessionStorage on load).
 *
 * The error itself is not shown: a stack trace helps nobody at a fleet desk and
 * can leak internals. It is logged, so it is still in the browser console.
 */

import { Component, type ErrorInfo, type ReactNode } from "react";
import { ErrorPage, errorPrimaryClass, errorSecondaryClass } from "./ErrorPage";

interface State {
  failed: boolean;
}

export class ErrorBoundary extends Component<{ children: ReactNode }, State> {
  state: State = { failed: false };

  static getDerivedStateFromError(): State {
    return { failed: true };
  }

  componentDidCatch(error: Error, info: ErrorInfo): void {
    console.error("BytePrism crashed while rendering:", error, info.componentStack);
  }

  render(): ReactNode {
    if (!this.state.failed) return this.props.children;
    return (
      <main className="min-h-screen bg-canvas">
        <ErrorPage
          kind="crashed"
          primary={
            <button type="button" className={errorPrimaryClass} onClick={() => window.location.reload()}>
              Reload
            </button>
          }
          secondary={
            <a className={errorSecondaryClass} href="/dashboards">
              Back to dashboards
            </a>
          }
        />
      </main>
    );
  }
}
