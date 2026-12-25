import type { KeyboardEvent } from "react";

/**
 * While a select's own list is open, its keys belong to it. The system's list
 * swallowed them; a styled one lets them bubble, so the Enter that picks a row or
 * the Escape that closes the list would also reach the dialog around it, and the
 * panel editor would close.
 */
export function keepOpenMenuKeys(event: KeyboardEvent<HTMLSelectElement>): void {
  let open = false;
  try {
    open = event.currentTarget.matches(":open");
  } catch {
    // A browser that does not know :open draws the system's list.
  }
  if (open) event.stopPropagation();
}
