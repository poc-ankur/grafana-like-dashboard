/**
 * Select — one look for every dropdown.
 *
 * A native <select> underneath, on purpose: it keeps the platform picker on a
 * tablet, type-ahead, and the accessible role for free. What it replaces is the
 * mismatch the UI audit found: the OS chevron and OS height sitting beside
 * custom pill groups. The chevron, height, radius and focus ring now come from
 * tokens, the same as the segmented range control next to it.
 */

import type { SelectHTMLAttributes } from "react";
import { Icon } from "./Icon";

interface SelectProps extends Omit<SelectHTMLAttributes<HTMLSelectElement>, "className"> {
  /** Extra classes for the wrapper, e.g. a max width. */
  className?: string;
}

export function Select({ className = "", children, ...props }: SelectProps) {
  return (
    <span className={`relative inline-flex ${className}`.trim()}>
      <select
        {...props}
        className="min-h-[var(--control-height)] w-full appearance-none rounded-[var(--radius-control)] border border-line-strong bg-surface py-0 pr-8 pl-3 text-[13px] text-ink"
      >
        {children}
      </select>
      <Icon
        name="caretDown"
        className="pointer-events-none absolute top-1/2 right-3 -translate-y-1/2 text-[10px] text-muted"
      />
    </span>
  );
}
