/**
 * Theme, view style and sidebar follow the account. The browser keeps its own
 * copy too, so the first paint needs no request and never flashes.
 */

import { ApiFailure } from "../shared/api/apiError";
import { get, set } from "../shared/storage/workspace";
import { showErrorToast } from "../shared/ui/errorToast";
import { DASH_VIEWS, type DashView } from "../features/dashboards/domain/panelSpec";
import { readDashViewFromUrl } from "./useDashViewUrlSync";
import { useUi } from "./uiStore";

const KEY = "byteprism.preferences";

const current = () => {
  const { theme, dashView, sidebarCollapsed } = useUi.getState();
  return { theme, dashView, sidebarCollapsed };
};

function apply(saved: Record<string, unknown>): void {
  const ui = useUi.getState();
  if (saved.theme === "light" || saved.theme === "dark") ui.setTheme(saved.theme);
  if (typeof saved.sidebarCollapsed === "boolean") ui.setSidebarCollapsed(saved.sidebarCollapsed);
  // A view named in the address is what was asked for.
  if (!readDashViewFromUrl() && (DASH_VIEWS as readonly unknown[]).includes(saved.dashView)) ui.setDashView(saved.dashView as DashView);
}

/** Returns the function that stops syncing. */
export function syncPreferences(): () => void {
  let stopped = false;
  let unsubscribe = () => {};
  const atStart = JSON.stringify(current());

  void get(KEY).then(
    (saved) => {
      if (stopped) return;
      // A choice made while this was loading is newer than what was stored.
      const untouched = JSON.stringify(current()) === atStart;
      if (untouched && saved && typeof saved === "object") apply(saved as Record<string, unknown>);
      let last = JSON.stringify(current());
      const save = () =>
        void set(KEY, current()).catch((error: unknown) => {
          // Signed out: held, and the sign-in dialog is already up.
          if (error instanceof ApiFailure && error.error.kind === "signed-out") return;
          showErrorToast({ message: "Your theme and view could not be saved to your account. This browser remembers them." });
        });
      if (!untouched) save();
      unsubscribe = useUi.subscribe(() => {
        const next = JSON.stringify(current());
        if (next === last) return;
        last = next;
        save();
      });
    },
    // Unreadable: this browser's own copy stands, and nothing is overwritten.
    () => {},
  );

  return () => {
    stopped = true;
    unsubscribe();
  };
}
