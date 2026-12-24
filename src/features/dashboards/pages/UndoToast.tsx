/**
 * The way back from the two actions that destroy work: deleting a panel from
 * its menu, and resetting a dashboard. The assistant's own delete offers its
 * undo in the conversation, so it does not come through here.
 */

import { useEffect, useRef, useState } from "react";
import { useDashboard, type Undoable } from "../data/dashboardsStore";
import { Toast, TOAST_ACTION } from "../../../shared/ui/Toast";

/** How long a delete can be undone from here once the user has left it alone. */
export const UNDO_MS = 12_000;

function messageFor(undoable: Undoable): string {
  if (undoable.kind === "deleted") return `Deleted “${undoable.removed.spec.title}” from every view.`;
  return undoable.removed
    ? `“${undoable.before.name}” was removed.`
    : `“${undoable.before.name}” was reset to how it started.`;
}

export function UndoToast() {
  const undoable = useDashboard((s) => s.undoable);
  const undo = useDashboard((s) => s.undo);
  const dismiss = useDashboard((s) => s.dismissUndo);
  const button = useRef<HTMLButtonElement | null>(null);
  const [hovered, setHovered] = useState(false);
  const [focused, setFocused] = useState(false);

  useEffect(() => {
    // The deleted panel took the focused menu with it. Only then: a user who
    // has already moved on is not pulled back.
    if (undoable && document.activeElement === document.body) button.current?.focus();
  }, [undoable]);

  // A reset can discard a whole dashboard of work, so that offer waits.
  const timed = undoable?.kind === "deleted" && !hovered && !focused;
  useEffect(() => {
    if (!timed) return;
    const timer = window.setTimeout(dismiss, UNDO_MS);
    return () => window.clearTimeout(timer);
  }, [timed, undoable, dismiss]);

  // The buttons leave with the message, and a removed element never says it lost
  // the pointer or the focus.
  const close = (action: () => void) => () => {
    setHovered(false);
    setFocused(false);
    action();
  };

  return (
    <Toast
      message={undoable ? messageFor(undoable) : null}
      onDismiss={close(dismiss)}
      onHoverChange={setHovered}
      onFocusChange={setFocused}
    >
      <button ref={button} type="button" data-guide="undo" onClick={close(undo)} className={TOAST_ACTION}>
        Undo
      </button>
    </Toast>
  );
}
