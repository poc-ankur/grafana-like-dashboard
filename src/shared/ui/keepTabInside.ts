/** Keeps Tab going round inside an open dialog. Call it from the dialog's onKeyDown. */

import type { KeyboardEvent } from "react";

const FOCUSABLE = 'button, [href], input, select, textarea, [tabindex]:not([tabindex="-1"])';

export function keepTabInside(event: KeyboardEvent, dialog: HTMLElement | null): void {
  if (event.key !== "Tab") return;
  const items = Array.from(dialog?.querySelectorAll<HTMLElement>(FOCUSABLE) ?? []).filter((el) => !el.hasAttribute("disabled"));
  const first = items[0];
  const last = items.at(-1);
  if (!first || !last) return;
  if (event.shiftKey && document.activeElement === first) {
    event.preventDefault();
    last.focus();
  } else if (!event.shiftKey && document.activeElement === last) {
    event.preventDefault();
    first.focus();
  }
}
