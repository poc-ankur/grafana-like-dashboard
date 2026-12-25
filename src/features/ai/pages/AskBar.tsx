/**
 * Ask bar — where a conversation with the assistant starts.
 *
 * It only takes the first message: Enter opens the side chat with that message
 * already sent, and the chat does the rest. It is hidden while the chat is open,
 * so there is never a second place to type.
 */

import { useRef, useState } from "react";
import { useUi } from "../../../app/uiStore";
import { useScope } from "../../../shared/scope/scopeStore";
import { helpTarget } from "../../../shared/help/targets";
import { Icon } from "../../../shared/ui/Icon";
import { checkModel, useModelStatus } from "../data/modelStatus";
import { questionsFor, suggestionsFor } from "../domain/suggestions";
import { PRIVACY_NOTE } from "./labels";

export function AskBar() {
  const openAssistant = useUi((s) => s.openAssistant);
  const fleetId = useScope((s) => s.fleetId);
  const modelOn = useModelStatus((s) => s.on);
  const [prompt, setPrompt] = useState("");
  // Suggestion chips only while the bar is in use: shown permanently they are
  // four more things above the first chart. Closing is delayed a beat so a click
  // on a chip still lands (the input blurs on mousedown, before the click).
  const [open, setOpen] = useState(false);
  const closeTimer = useRef<number | undefined>(undefined);

  const ask = (text: string) => {
    if (text.trim()) openAssistant({ prompt: text.trim() });
  };

  return (
    <div
      className="flex flex-col gap-2"
      onFocus={() => {
        window.clearTimeout(closeTimer.current);
        setOpen(true);
        // Said here too, because Enter sends the first message straight away.
        checkModel();
      }}
      onBlur={() => {
        window.clearTimeout(closeTimer.current);
        closeTimer.current = window.setTimeout(() => setOpen(false), 150);
      }}
    >
      <form
        onSubmit={(event) => {
          event.preventDefault();
          ask(prompt);
        }}
        className="flex gap-2"
      >
        <label className="sr-only" htmlFor="ask">
          Ask about your fleet or describe a panel
        </label>
        {/* The accent border is this bar's alone: it is the main way to a panel,
            so at rest nothing else above the panels carries the accent as strongly. */}
        <span className="relative flex min-w-0 flex-1">
          <Icon name="sparkle" className="pointer-events-none absolute top-1/2 left-3.5 -translate-y-1/2 text-[13px] text-accent-text" />
          <input
            id="ask"
            {...helpTarget("ask")}
            value={prompt}
            onChange={(e) => setPrompt(e.target.value)}
            placeholder="Ask about your fleet or describe a panel"
            autoComplete="off"
            className="min-h-[44px] w-full min-w-0 rounded-[var(--radius-control)] border border-accent-mark bg-surface pr-3.5 pl-10 text-[13px] text-ink placeholder:text-muted"
          />
        </span>
        <button
          type="submit"
          disabled={prompt.trim().length === 0}
          className="inline-flex min-h-[44px] items-center gap-2 rounded-[var(--radius-control)] bg-accent px-4 text-[13px] font-medium text-accent-ink disabled:bg-accent-weak disabled:text-ink"
        >
          Ask
        </button>
      </form>

      {open && (
        <ul className="flex flex-wrap gap-1.5" aria-label="Suggestions">
          {[...questionsFor(fleetId).slice(0, 2), ...suggestionsFor(fleetId)].map((s) => (
            <li key={s}>
              <button
                type="button"
                onClick={() => ask(s)}
                className="min-h-[28px] rounded-full border border-line-strong px-2.5 text-[12px] text-muted hover:text-ink"
              >
                {s}
              </button>
            </li>
          ))}
        </ul>
      )}
      {open && modelOn && <p className="text-[12px] text-muted">{PRIVACY_NOTE}</p>}
    </div>
  );
}
