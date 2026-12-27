/** One later tip, at the foot of the page (rules in features/help/domain/tips.ts).
 *  It waits for an undo or a failure to be answered: those are about the user's
 *  own work. */

import { useDashboard } from "../features/dashboards/data/dashboardsStore";
import { useErrorToast } from "../shared/ui/errorToast";
import { Toast, TOAST_ACTION } from "../shared/ui/Toast";
import { useGuide } from "./guideStore";

export function TipToast() {
  const tip = useGuide((s) => s.tip);
  const dismiss = useGuide((s) => s.dismissTip);
  const setTipsOff = useGuide((s) => s.setTipsOff);
  const undoing = useDashboard((s) => s.undoable !== null);
  const failed = useErrorToast((s) => s.shown !== null);

  return (
    <Toast message={tip && !undoing && !failed ? `Tip: ${tip.text}` : null} icon="tip" onDismiss={dismiss}>
      <button type="button" onClick={() => setTipsOff(true)} className={TOAST_ACTION}>
        Turn tips off
      </button>
    </Toast>
  );
}
