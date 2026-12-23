/**
 * SearchSelect — a select you can type into, for lists too long to scroll.
 *
 * The device list is 1,200 long. A native <select> forces a scroll through all
 * of them and can only jump by prefix (every ID starts the same), so finding
 * one device was impractical and the list was cut to the first 40, which made
 * most devices unreachable. This one filters as you type, on any part of the
 * text ("0146", or "stale" to list the silent ones).
 *
 * The WAI-ARIA 1.2 combobox pattern with a list popup: one real text input that
 * owns the keyboard focus the whole time, and a listbox whose active option is
 * pointed at with aria-activedescendant rather than moved to. Down/Up move,
 * Enter picks, Escape closes and puts the text back, and a click picks. At most
 * `maxResults` rows are drawn, and the popup says how many matched, so a short
 * query never paints a thousand rows. First entry clears the selection.
 */

import { useEffect, useMemo, useRef, useState, type KeyboardEvent } from "react";
import { Icon } from "./Icon";

export interface SearchOption {
  value: string;
  /** What is shown, and what the search matches against. */
  label: string;
}

interface SearchSelectProps {
  id: string;
  /** The control's accessible name: it has no visible label of its own. */
  label: string;
  options: readonly SearchOption[];
  /** The selected option's value, or null for "none" (the clear entry). */
  value: string | null;
  onChange: (value: string | null) => void;
  /** The entry that clears the selection; always first when nothing is typed. */
  clearLabel: string;
  /** How many matching rows are drawn at most. */
  maxResults?: number;
  /** Extra classes for the wrapper, e.g. a width. */
  className?: string;
}

interface Entry {
  value: string | null;
  label: string;
}

export function SearchSelect({ id, label, options, value, onChange, clearLabel, maxResults = 50, className = "" }: SearchSelectProps) {
  const [open, setOpen] = useState(false);
  // What the user has typed. Null means "not typing": the input shows the selection.
  const [query, setQuery] = useState<string | null>(null);
  const [active, setActive] = useState(0);
  const listRef = useRef<HTMLUListElement | null>(null);

  const selectedLabel = options.find((o) => o.value === value)?.label ?? clearLabel;
  const q = (query ?? "").trim().toLowerCase();

  const matches = useMemo(() => (q ? options.filter((o) => o.label.toLowerCase().includes(q)) : options), [options, q]);
  const shown = matches.slice(0, maxResults);

  // The clear entry leads while nothing is typed; once the user is searching,
  // only matches are listed.
  const entries: Entry[] = useMemo(() => (q ? shown : [{ value: null, label: clearLabel }, ...shown]), [q, shown, clearLabel]);

  // Keep the highlighted row in view as the arrow keys move it.
  useEffect(() => {
    if (!open) return;
    listRef.current?.children[active]?.scrollIntoView?.({ block: "nearest" });
  }, [open, active]);

  function close() {
    setOpen(false);
    setQuery(null);
  }

  function pick(index: number) {
    const entry = entries[index];
    if (!entry) return;
    onChange(entry.value);
    close();
  }

  function onKeyDown(event: KeyboardEvent<HTMLInputElement>) {
    switch (event.key) {
      case "ArrowDown":
        event.preventDefault();
        if (!open) return setOpen(true);
        setActive((i) => Math.min(i + 1, entries.length - 1));
        break;
      case "ArrowUp":
        event.preventDefault();
        if (open) setActive((i) => Math.max(i - 1, 0));
        break;
      case "Home":
        if (open) {
          event.preventDefault();
          setActive(0);
        }
        break;
      case "End":
        if (open) {
          event.preventDefault();
          setActive(entries.length - 1);
        }
        break;
      case "Enter":
        // Only swallow Enter while it picks a row; otherwise it submits as usual.
        if (open && entries.length > 0) {
          event.preventDefault();
          pick(active);
        }
        break;
      case "Escape":
        if (open) {
          // Closing the list is this control's; the page behind keeps its own Escape.
          event.stopPropagation();
          close();
        }
        break;
    }
  }

  const hint =
    q && shown.length === 0
      ? `No match for “${query?.trim()}”`
      : matches.length > shown.length
        ? `Showing ${shown.length} of ${matches.length.toLocaleString()}. Keep typing to narrow.`
        : `${matches.length.toLocaleString()} ${matches.length === 1 ? "match" : "matches"}`;

  return (
    <span className={`relative inline-flex ${className}`.trim()}>
      <input
        id={id}
        role="combobox"
        aria-label={label}
        aria-expanded={open}
        aria-controls={`${id}-list`}
        aria-autocomplete="list"
        aria-activedescendant={open && entries.length > 0 ? `${id}-opt-${active}` : undefined}
        autoComplete="off"
        spellCheck={false}
        type="text"
        value={open && query !== null ? query : selectedLabel}
        onFocus={(e) => {
          setOpen(true);
          setActive(0);
          // Selected, so typing replaces it at once instead of appending to it.
          e.currentTarget.select();
        }}
        onBlur={close}
        onChange={(e) => {
          setQuery(e.target.value);
          setOpen(true);
          setActive(0);
        }}
        onClick={() => setOpen(true)}
        onKeyDown={onKeyDown}
        className="min-h-[var(--control-height)] w-full rounded-[var(--radius-control)] border border-line-strong bg-surface py-0 pr-8 pl-3 text-[13px] text-ink"
      />
      <Icon name="caretDown" className="pointer-events-none absolute top-1/2 right-3 -translate-y-1/2 text-[10px] text-muted" />

      {open && (
        <div className="absolute top-full left-0 z-40 mt-1 w-full min-w-[14rem] overflow-hidden rounded-[var(--radius-control)] border border-line-strong bg-surface shadow-[0_8px_24px_rgba(11,11,11,0.12)]">
          <ul ref={listRef} id={`${id}-list`} role="listbox" aria-label={label} className="max-h-64 overflow-y-auto py-1">
            {entries.map((entry, i) => (
              <li
                key={entry.value ?? "__clear"}
                id={`${id}-opt-${i}`}
                role="option"
                aria-selected={entry.value === value}
                // Mouse down, not click: the input would blur first and close the list.
                onMouseDown={(e) => {
                  e.preventDefault();
                  pick(i);
                }}
                onMouseMove={() => active !== i && setActive(i)}
                className={
                  "flex cursor-pointer items-center gap-2 px-3 py-1.5 text-[13px] text-ink " +
                  (i === active ? "bg-sunken " : "") +
                  (entry.value === value ? "font-semibold" : "")
                }
              >
                <span className="flex-1 truncate">{entry.label}</span>
                {entry.value === value && <Icon name="check" className="text-[10px] text-accent-text" />}
              </li>
            ))}
          </ul>
          {/* Announced as it changes, so a screen-reader user hears the result count. */}
          <p role="status" aria-live="polite" className="border-t border-line px-3 py-1.5 text-[12px] text-muted">
            {hint}
          </p>
        </div>
      )}
    </span>
  );
}
