/**
 * The one tinted pill. A status chip always carries a word; the dot only
 * repeats it, so nothing is said by colour alone.
 */

import type { ReactNode } from "react";

export type ChipTone = "ok" | "warn" | "crit" | "neutral";

const TONE: Record<ChipTone, string> = {
  ok: "bg-ok-weak text-ok-ink",
  warn: "bg-warn-weak text-warn-ink",
  crit: "bg-crit-weak text-crit-ink",
  neutral: "bg-sunken text-ink",
};

const DOT: Record<ChipTone, string | undefined> = {
  ok: "var(--color-ok)",
  warn: "var(--color-warn)",
  crit: "var(--color-crit)",
  neutral: undefined,
};

export function Chip({
  tone = "neutral",
  dot,
  className = "",
  children,
}: {
  tone?: ChipTone;
  /** A dot colour, or `false` for none. Defaults to the tone's own. */
  dot?: string | false;
  className?: string;
  children: ReactNode;
}) {
  const color = dot === false ? undefined : (dot ?? DOT[tone]);
  return (
    <span className={`inline-flex items-center gap-1.5 whitespace-nowrap rounded-full px-2 py-0.5 text-[12px] ${TONE[tone]} ${className}`}>
      {color && <span aria-hidden="true" className="size-1.5 shrink-0 rounded-full" style={{ background: color }} />}
      {children}
    </span>
  );
}
