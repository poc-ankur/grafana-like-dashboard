/**
 * Select — one look for every dropdown.
 *
 * A native <select> underneath, on purpose: it keeps the platform picker on a
 * tablet, type-ahead, and the accessible role for free. What it replaces is the
 * mismatch the UI audit found: the OS chevron and OS height sitting beside
 * custom pill groups. The chevron, height, radius and focus ring now come from
 * tokens, the same as the segmented range control next to it. The list it opens is
 * styled too, where the browser allows it (menus.css).
 */

import type { SelectHTMLAttributes } from "react";
import { Icon } from "./Icon";
import { keepOpenMenuKeys } from "./openMenuKeys";

interface SelectProps extends Omit<SelectHTMLAttributes<HTMLSelectElement>, "className" | "onKeyDown"> {
  /** Extra classes for the wrapper, e.g. a max width. */
  className?: string;
}

export function Select({ className = "", children, ...props }: SelectProps) {
  return (
    <span className={`relative inline-flex ${className}`.trim()}>
      <select
        {...props}
        onKeyDown={keepOpenMenuKeys}
        className="menu-select menu-field min-h-[var(--control-height)] w-full appearance-none text-ellipsis rounded-[var(--radius-control)] border border-line-strong bg-surface py-0 pr-8 pl-3 text-[13px] text-ink"
      >
        {children}
      </select>
      <Icon
        name="caretDown"
        className="menu-caret pointer-events-none absolute top-1/2 right-3 -translate-y-1/2 text-[10px] text-muted"
      />
    </span>
  );
}
