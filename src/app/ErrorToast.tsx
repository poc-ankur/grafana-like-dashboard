/** A background failure, said at the foot of the page until it is dismissed. It
 *  waits for an undo to be answered: that offer runs out, and this does not. */

import { useDashboard } from "../features/dashboards/data/dashboardsStore";
import { dismissErrorToast, useErrorToast } from "../shared/ui/errorToast";
import { Toast, TOAST_ACTION } from "../shared/ui/Toast";

export function ErrorToast() {
  const shown = useErrorToast((s) => s.shown);
  const undoing = useDashboard((s) => s.undoable !== null);
  const action = shown?.action;

  return (
    <Toast message={shown && !undoing ? shown.message : null} icon="error" onDismiss={dismissErrorToast}>
      {action && (
        <button
          type="button"
          className={TOAST_ACTION}
          onClick={() => {
            dismissErrorToast();
            action.run();
          }}
        >
          {action.label}
        </button>
      )}
    </Toast>
  );
}
