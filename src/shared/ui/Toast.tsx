/**
 * A short message at the foot of the page, with something to do about it.
 *
 * The element that speaks (role="status") is always in the page and only its
 * text changes: a screen reader announces a change inside a region it already
 * knows, and often misses one that arrives with its words already in it.
 * It starts at the page's own left edge, clear of the sidebar and of the
 * assistant and editor, which dock on the right.
 */

import type { ReactNode } from "react";
import { Icon, type IconName } from "./Icon";

interface ToastProps {
  /** Null keeps the announcing region in the page, with nothing shown. */
  message: string | null;
  icon?: IconName;
  onDismiss: () => void;
  children?: ReactNode;
  onHoverChange?: (over: boolean) => void;
  onFocusChange?: (inside: boolean) => void;
}

export function Toast({ message, icon, onDismiss, children, onHoverChange, onFocusChange }: ToastProps) {
  return (
    <div
      onPointerEnter={() => onHoverChange?.(true)}
      onPointerLeave={() => onHoverChange?.(false)}
      onFocus={() => onFocusChange?.(true)}
      onBlur={() => onFocusChange?.(false)}
      className={
        message
          ? "fixed bottom-5 left-[calc(var(--sidebar-width,64px)+20px)] z-30 flex max-w-[min(560px,calc(100vw-var(--sidebar-width,64px)-40px))] flex-wrap items-center gap-x-3 gap-y-2 rounded-[var(--radius-control)] border border-line-strong bg-surface py-2 pr-2 pl-3.5 text-[13px] text-ink shadow-[0_12px_32px_-8px_rgba(0,0,0,0.35)]"
          : "sr-only"
      }
    >
      {message && icon && <Icon name={icon} className="text-[13px] text-accent-text" />}
      <p role="status" className="min-w-0 flex-1 basis-[200px]">
        {message}
      </p>
      {message && (
        <div className="flex items-center gap-1">
          {children}
          <button
            type="button"
            onClick={onDismiss}
            className="min-h-[36px] rounded-[var(--radius-control)] px-2.5 text-[13px] text-muted hover:bg-sunken hover:text-ink"
          >
            Dismiss
          </button>
        </div>
      )}
    </div>
  );
}

export const TOAST_ACTION =
  "min-h-[36px] rounded-[var(--radius-control)] border border-line-strong bg-surface px-3 text-[13px] font-medium text-ink hover:bg-sunken";
