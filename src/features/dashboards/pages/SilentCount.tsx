/**
 * "59/1200 not reporting", and what that means when it is selected.
 *
 * This is the line that keeps the product honest, and its reason used to be
 * only in a tooltip, which a tablet never shows. The count is one line at every
 * width (PanelShell's footer): on a narrow panel it shortens to "N silent".
 */

import { useEffect, useId, useRef, useState } from "react";
import type { Freshness } from "../../../shared/query/types";
import { helpTarget } from "../../../shared/help/targets";
import { Icon } from "../../../shared/ui/Icon";
import { reportingLevel } from "../domain/orbitChrome";

/** The note's width. Wider than the smallest panels, so it may have to open to the left. */
const NOTE_PX = 260;

export function SilentCount({ freshness }: { freshness: Freshness }) {
  const { staleCount, totalCount } = freshness;
  const id = useId();
  const root = useRef<HTMLDivElement | null>(null);
  const button = useRef<HTMLButtonElement | null>(null);
  const [open, setOpen] = useState<"right" | "left" | null>(null);

  useEffect(() => {
    if (!open) return;
    const outside = (event: PointerEvent) => {
      if (!root.current?.contains(event.target as Node)) setOpen(null);
    };
    document.addEventListener("pointerdown", outside, true);
    return () => document.removeEventListener("pointerdown", outside, true);
  }, [open]);

  if (staleCount === 0) return <span />;

  const reason = `${staleCount} of ${totalCount} devices have sent nothing for over three reporting intervals. They are excluded from this panel, not drawn as zero.`;

  const toggle = () => {
    if (open) return setOpen(null);
    const from = button.current?.getBoundingClientRect().left ?? 0;
    const edge = root.current?.closest("main, [role=dialog]")?.getBoundingClientRect().right ?? window.innerWidth;
    setOpen(from + NOTE_PX > edge ? "left" : "right");
  };

  return (
    <div
      ref={root}
      onKeyDown={(event) => {
        if (event.key !== "Escape" || !open) return;
        // This Escape closes the note, not the expanded panel around it.
        event.stopPropagation();
        setOpen(null);
        button.current?.focus();
      }}
    >
      <p
        // Amber for a few silent devices, red once a tenth or more are — the
        // same reporting rule the Orbit dial and Ledger use.
        className={"shrink-0 text-[12px] whitespace-nowrap " + (reportingLevel(100 * (1 - staleCount / Math.max(totalCount, 1))) === "crit" ? "text-crit-ink" : "text-warn-ink")}
        title={reason}
      >
        <button
          ref={button}
          type="button"
          {...helpTarget("silent")}
          onClick={toggle}
          aria-expanded={open !== null}
          aria-controls={open ? id : undefined}
          aria-label={`${staleCount}/${totalCount} not reporting. Why?`}
          // The line is 22px tall so that it takes nothing from a small panel;
          // the area that answers a finger is larger than the line.
          className="relative cursor-pointer underline decoration-dotted underline-offset-[3px] before:absolute before:-inset-x-2 before:-inset-y-[9px]"
        >
          <span className="@max-[260px]:hidden">
            {staleCount}/{totalCount} not reporting
          </span>
          <span className="hidden @max-[260px]:inline @max-[110px]:hidden" aria-hidden="true">
            {staleCount} silent
          </span>
          {/* Only the very narrowest tiles (under ~110px of footer): the count
              alone, coloured by severity. Wider tiles keep "N silent", since a
              bare number says nothing. */}
          <span className="hidden items-center gap-1 @max-[110px]:inline-flex" aria-hidden="true">
            <Icon name="dot" className="text-[5px]" />
            {staleCount}
          </span>
        </button>
      </p>
      {open && (
        <div
          id={id}
          role="note"
          style={{ width: NOTE_PX }}
          className={
            "absolute bottom-full z-30 mb-2 rounded-xl border border-line-strong bg-surface p-3 text-left text-[13px] leading-relaxed whitespace-normal text-ink shadow-[0_12px_32px_-8px_rgba(0,0,0,0.28)] " +
            (open === "left" ? "right-0" : "left-0")
          }
        >
          {reason}
        </div>
      )}
    </div>
  );
}
