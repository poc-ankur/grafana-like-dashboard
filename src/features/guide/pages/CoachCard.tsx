/**
 * The guide's card: what to do now, and the ways out. It is the assistant shrunk
 * so that it does not cover what it is talking about. It moves to whichever
 * corner leaves the target in view.
 */

import { useState, type ReactNode } from "react";
import { Icon } from "../../../shared/ui/Icon";
import type { Corner } from "../domain/placement";
import { BUTTON, PRIMARY } from "./buttons";

const PLACE: Record<Corner, string> = {
  "bottom-left": "bottom-4 left-[80px]",
  "bottom-right": "bottom-4 right-4",
  "top-right": "top-4 right-4",
  "top-left": "top-4 left-[80px]",
};


export function CoachCard({ corner, title, onClose, onEscape, children }: { corner: Corner; title: string; onClose: () => void; onEscape?: () => void; children: ReactNode }) {
  const [asking, setAsking] = useState(false);
  return (
    <section
      aria-label="Guide"
      onKeyDown={(event) => {
        if (event.key !== "Escape") return;
        event.stopPropagation();
        if (onEscape) return onEscape();
        setAsking(true);
      }}
      className={`fixed z-50 max-h-[calc(100vh-32px)] w-[min(320px,calc(100vw-96px))] overflow-y-auto rounded-[var(--radius-panel)] border border-accent bg-surface p-3 text-ink shadow-[0_16px_40px_-8px_rgba(0,0,0,0.4)] ${PLACE[corner]}`}
    >
      <div className="flex items-center gap-2">
        <Icon name="sparkle" className="text-[13px] text-accent-text" />
        <h2 className="min-w-0 flex-1 text-[13px] font-semibold">{title}</h2>
        <button type="button" onClick={onClose} aria-label="End walkthrough" title="End walkthrough" className="grid size-[32px] shrink-0 place-items-center rounded text-muted hover:text-ink">
          <Icon name="close" className="text-[12px]" />
        </button>
      </div>
      {asking ? (
        <div className="mt-1">
          <p className="text-[13px] leading-relaxed">End the walkthrough? Your place is kept.</p>
          <div className="mt-2 flex gap-2">
            <button type="button" autoFocus onClick={onClose} className={PRIMARY}>
              End
            </button>
            <button type="button" onClick={() => setAsking(false)} className={BUTTON}>
              Keep going
            </button>
          </div>
        </div>
      ) : (
        children
      )}
    </section>
  );
}
