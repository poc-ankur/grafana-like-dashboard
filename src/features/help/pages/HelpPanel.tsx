/**
 * Help for the whole app, in a panel beside the dashboard rather than over it,
 * so the thing being read about stays in view. It holds words and buttons only:
 * the app hands it the current project's example questions and does the asking
 * and the pointing, so Help reaches into no other feature.
 */

import { useEffect, useRef, useState } from "react";
import { Icon } from "../../../shared/ui/Icon";
import { HELP_SECTIONS, searchShortcuts, searchTopics, type HelpSectionId, type HelpTopic } from "../domain/topics";

interface HelpPanelProps {
  /** Where to open, for a way in that asks for one part. */
  at: HelpSectionId | null;
  /** Too narrow to sit beside the page, so it lies over it. */
  overlay: boolean;
  /** Questions and requests the current project can answer. */
  examples: readonly string[];
  onAsk: (text: string) => void;
  onShow: (topic: HelpTopic) => void;
  /** The topic whose control was looked for and is not on the page. */
  missing: string | null;
  tipsOff: boolean;
  onTipsOff: (off: boolean) => void;
  onClose: () => void;
  onWalk: () => void;
}

const button = "min-h-[36px] rounded-[var(--radius-control)] border border-line-strong bg-surface px-3 text-[13px] font-medium text-ink hover:bg-sunken";

export function HelpPanel({ at, overlay, examples, onAsk, onShow, missing, tipsOff, onTipsOff, onClose, onWalk }: HelpPanelProps) {
  const root = useRef<HTMLElement | null>(null);
  const [query, setQuery] = useState("");
  const topics = searchTopics(query);
  const shortcuts = searchShortcuts(query);
  const searching = query.trim() !== "";

  const goTo = (id: HelpSectionId) => {
    const heading = root.current?.querySelector<HTMLElement>(`[data-section="${id}"]`);
    heading?.scrollIntoView?.({ block: "start" });
    heading?.focus({ preventScroll: true });
  };

  // Focus comes in on opening and goes back on closing. Not to the search box:
  // on a tablet that would bring up the keyboard over the text.
  useEffect(() => {
    const opener = document.activeElement;
    root.current?.querySelector<HTMLElement>("h2")?.focus({ preventScroll: true });
    return () => {
      // Unless closing was a step on the way to a control on the page.
      const nowhere = document.activeElement === document.body || document.activeElement === null;
      if (nowhere && opener instanceof HTMLElement && opener.isConnected) opener.focus({ preventScroll: true });
    };
  }, []);

  useEffect(() => {
    if (at) goTo(at);
  }, [at]);

  return (
    <aside
      ref={root}
      aria-label="Help"
      onKeyDown={(event) => {
        if (event.key !== "Escape") return;
        event.stopPropagation();
        onClose();
      }}
      className={
        "flex flex-col border-r border-line bg-canvas text-ink " +
        (overlay ? "fixed inset-y-0 left-[64px] z-30 w-[min(360px,calc(100vw-64px))] max-sm:left-0 max-sm:w-[min(360px,100vw)] shadow-[8px_0_24px_rgba(11,11,11,0.18)]" : "h-screen w-[340px] shrink-0")
      }
    >
      <header className="flex shrink-0 flex-col gap-3 border-b border-line px-4 py-3">
        <div className="flex items-center justify-between gap-2">
          <h2 tabIndex={-1} className="text-[15px] font-semibold outline-none">
            Help
          </h2>
          <button type="button" onClick={onClose} aria-label="Close help" title="Close" className="grid size-9 place-items-center rounded-lg text-muted hover:bg-sunken hover:text-ink">
            <Icon name="close" className="text-[14px]" />
          </button>
        </div>
        <button type="button" onClick={onWalk} className={button}>
          Walk me through it
        </button>
        <input
          type="search"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          aria-label="Search help"
          placeholder="Search help"
          autoComplete="off"
          className="min-h-[40px] rounded-[var(--radius-control)] border border-line-strong bg-surface px-3 text-[14px] text-ink placeholder:text-muted"
        />
        {!searching && (
          <nav aria-label="Help sections" className="flex flex-wrap gap-1.5">
            {HELP_SECTIONS.map((s) => (
              <button
                key={s.id}
                type="button"
                onClick={() => goTo(s.id)}
                className="min-h-[30px] rounded-full border border-line-strong px-2.5 text-[12px] text-muted hover:bg-sunken hover:text-ink"
              >
                {s.title}
              </button>
            ))}
          </nav>
        )}
      </header>

      <div className="min-h-0 flex-1 overflow-y-auto px-4 pb-6">
        <p role="status" className={searching ? "pt-3 text-[12px] text-muted" : "sr-only"}>
          {searching ? (topics.length + shortcuts.length === 0 ? "Nothing found. Try another word." : `${topics.length + shortcuts.length} found`) : ""}
        </p>

        {HELP_SECTIONS.map((section) => {
          const mine = topics.filter((t) => t.section === section.id);
          const keys = section.id === "shortcuts" ? shortcuts : [];
          if (mine.length + keys.length === 0) return null;
          return (
            <section key={section.id} aria-labelledby={`help-${section.id}`} className="pt-5">
              <h3
                id={`help-${section.id}`}
                data-section={section.id}
                tabIndex={-1}
                className="mb-1 scroll-mt-3 text-[12px] font-semibold tracking-wide text-muted uppercase outline-none"
              >
                {section.title}
              </h3>
              {section.id === "demo" && !searching && (
                <p className="mb-1 text-[12px] text-muted">For showing and testing the app. Not needed for everyday use.</p>
              )}

              {mine.map((topic) => (
                <Topic
                  // A new element when a search starts or ends, so every match
                  // opens and then closes again. Between, the user's own choice stands.
                  key={topic.id + (searching ? "-found" : "")}
                  topic={topic}
                  open={searching || section.id === "start" || missing === topic.id}
                  missing={missing === topic.id}
                  onShow={onShow}
                />
              ))}

              {section.id === "asking" && !searching && examples.length > 0 && (
                <div className="pt-3">
                  <h4 className="mb-1.5 text-[13px] font-medium">Try one for this fleet</h4>
                  <ul className="flex flex-col items-start gap-1.5">
                    {examples.map((text) => (
                      <li key={text}>
                        <button type="button" onClick={() => onAsk(text)} className={button + " py-1.5 text-left font-normal"}>
                          {text}
                        </button>
                      </li>
                    ))}
                  </ul>
                </div>
              )}

              {keys.length > 0 && (
                <dl className="text-[13px]">
                  {keys.map((s) => (
                    <div key={s.does} className="flex items-baseline gap-3 border-b border-line py-2 last:border-b-0">
                      <dt className="flex w-[130px] shrink-0 flex-wrap gap-1">
                        {s.keys.map((k) => (
                          <kbd key={k} className="rounded border border-line-strong bg-surface px-1.5 py-0.5 font-mono text-[12px]">
                            {k}
                          </kbd>
                        ))}
                      </dt>
                      <dd className="text-muted">{s.does}</dd>
                    </div>
                  ))}
                </dl>
              )}
            </section>
          );
        })}
      </div>

      <footer className="shrink-0 border-t border-line px-4 py-2.5">
        <label className="flex min-h-[32px] items-center gap-2 text-[13px] text-muted">
          <input type="checkbox" checked={!tipsOff} onChange={(e) => onTipsOff(!e.target.checked)} className="size-4 accent-[var(--color-accent)]" />
          Show tips now and then
        </label>
      </footer>
    </aside>
  );
}

function Topic({ topic, open, missing, onShow }: { topic: HelpTopic; open: boolean; missing: boolean; onShow: (topic: HelpTopic) => void }) {
  const root = useRef<HTMLDetailsElement | null>(null);
  // Help may have been closed to make room to look, so it reopens on the answer.
  useEffect(() => {
    if (missing) root.current?.scrollIntoView?.({ block: "nearest" });
  }, [missing]);

  return (
    <details ref={root} open={open} className="group/topic border-b border-line last:border-b-0">
      <summary className="flex min-h-[40px] cursor-pointer list-none items-center gap-2 py-1.5 text-[13px] font-medium [&::-webkit-details-marker]:hidden">
        <Icon name="chevronRight" className="text-[10px] text-muted transition-transform group-open/topic:rotate-90" />
        {topic.title}
      </summary>
      <div className="flex flex-col items-start gap-2 pb-3 pl-[18px] text-[13px] leading-relaxed text-muted">
        <p>{topic.body}</p>
        {topic.says && (
          <ul aria-label="Things to type" className="flex flex-col gap-1">
            {topic.says.map((s) => (
              <li key={s} className="text-ink">
                “{s}”
              </li>
            ))}
          </ul>
        )}
        {topic.ways && (
          <dl className="flex flex-col gap-1">
            {topic.ways.map((w) => (
              <div key={w.by} className="flex gap-2">
                <dt className="w-[62px] shrink-0 font-medium text-ink">{w.by}</dt>
                <dd>{w.how}</dd>
              </div>
            ))}
          </dl>
        )}
        {topic.target && (
          <button type="button" onClick={() => onShow(topic)} aria-label={`Show me: ${topic.title}`} className={button}>
            Show me
          </button>
        )}
        {missing && (
          <p role="alert" className="text-ink">
            It is not on the page right now. {topic.absent}
          </p>
        )}
      </div>
    </details>
  );
}
