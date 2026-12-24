/** The saved conversations: open, rename and delete. Beside the conversation in
 *  the full view, and a screen of its own where there is no room for both. */

import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { Icon } from "../../../shared/ui/Icon";
import { useAssistant } from "../data/assistantStore";
import { MAX_CONVERSATIONS, type Conversation } from "../domain/conversation";
import { cleanTitle, groupHistory, MAX_TITLE_CHARS } from "../domain/history";
import { danger, secondary } from "./styles";

const iconButton = "grid size-[36px] shrink-0 place-items-center rounded-[var(--radius-control)] text-muted hover:bg-sunken hover:text-ink";

export function ConversationList({ onOpened, onNew }: { onOpened: () => void; onNew: () => void }) {
  const conversation = useAssistant((s) => s.conversation);
  const others = useAssistant((s) => s.others);
  const openConversation = useAssistant((s) => s.openConversation);
  const rename = useAssistant((s) => s.renameConversation);
  const remove = useAssistant((s) => s.deleteConversation);
  const [acting, setActing] = useState<{ id: string; on: "rename" | "delete" } | null>(null);

  const all = useMemo(() => [conversation, ...others], [conversation, others]);
  const groups = groupHistory(all);
  const nav = useRef<HTMLElement | null>(null);
  // The button that was pressed is gone once its row changes, so focus is put
  // back on the row, or on New when the row itself went. As part of the same
  // change, not a frame later: by then another rename may be open, and this
  // would take the focus from it.
  const settled = useRef<string | null>(null);
  const settle = (id: string) => {
    settled.current = id;
    setActing(null);
  };
  useLayoutEffect(() => {
    if (acting || settled.current === null) return;
    const row = nav.current?.querySelector<HTMLElement>(`[data-conversation="${CSS.escape(settled.current)}"]`);
    settled.current = null;
    (row ?? nav.current?.querySelector<HTMLElement>("button"))?.focus();
  }, [acting]);

  return (
    <nav ref={nav} aria-label="Conversations" className="flex h-full min-h-0 flex-col">
      <div className="shrink-0 p-3">
        <button type="button" onClick={onNew} className={secondary + " w-full text-left"}>
          <Icon name="add" className="mr-2 text-[12px]" />
          New conversation
        </button>
      </div>
      <div className="min-h-0 flex-1 overflow-y-auto px-3 pb-4 [scrollbar-width:thin]">
        {groups.length === 0 && <p className="px-2 text-[13px] leading-relaxed text-muted">No conversations yet. They are kept in this browser once you send a message.</p>}
        {groups.map((group) => (
          <section key={group.label} aria-label={group.label} className="mb-3">
            <h3 className="px-2 py-1.5 text-[12px] font-medium text-muted">{group.label}</h3>
            <ul>
              {group.conversations.map((c) => (
                <li key={c.id}>
                  {acting?.id !== c.id ? (
                    <Row
                      c={c}
                      current={c.id === conversation.id}
                      onOpen={() => {
                        openConversation(c.id);
                        onOpened();
                      }}
                      onAct={(on) => setActing({ id: c.id, on })}
                    />
                  ) : acting.on === "rename" ? (
                    <Rename
                      c={c}
                      onDone={(title) => {
                        if (title) rename(c.id, title);
                        settle(c.id);
                      }}
                    />
                  ) : (
                    <Delete
                      c={c}
                      onKeep={() => settle(c.id)}
                      onDelete={() => {
                        remove(c.id);
                        settle(c.id);
                      }}
                    />
                  )}
                </li>
              ))}
            </ul>
          </section>
        ))}
        {all.length >= MAX_CONVERSATIONS && <p className="px-2 text-[12px] text-muted">The latest {MAX_CONVERSATIONS} are kept.</p>}
      </div>
    </nav>
  );
}

function Row({ c, current, onOpen, onAct }: { c: Conversation; current: boolean; onOpen: () => void; onAct: (on: "rename" | "delete") => void }) {
  return (
    <div className={"group flex items-center rounded-[var(--radius-control)] " + (current ? "bg-sunken" : "hover:bg-sunken")}>
      <button type="button" data-conversation={c.id} aria-current={current ? "true" : undefined} onClick={onOpen} title={c.title} className={"min-h-[36px] min-w-0 flex-1 truncate px-2 text-left text-[13px] text-ink first-letter:uppercase " + (current ? "font-medium" : "")}>
        {c.title}
      </button>
      {/* No width until the row is pointed at or reached by keyboard, so the
          title has it; always there on touch. */}
      <span className="flex shrink-0 [@media(hover:hover)]:w-0 [@media(hover:hover)]:overflow-hidden [@media(hover:hover)]:group-focus-within:w-auto [@media(hover:hover)]:group-hover:w-auto">
        <button type="button" onClick={() => onAct("rename")} aria-label={`Rename ${c.title}`} title="Rename" className={iconButton}>
          <Icon name="edit" className="text-[12px]" />
        </button>
        <button type="button" onClick={() => onAct("delete")} aria-label={`Delete ${c.title}`} title="Delete" className={iconButton}>
          <Icon name="delete" className="text-[12px]" />
        </button>
      </span>
    </div>
  );
}

function Rename({ c, onDone }: { c: Conversation; onDone: (title: string | null) => void }) {
  const [title, setTitle] = useState(c.title);
  const input = useRef<HTMLInputElement | null>(null);
  useEffect(() => {
    // select() alone does not move focus in every browser.
    input.current?.focus();
    input.current?.select();
  }, []);
  return (
    <form
      className="flex items-center gap-1 py-1"
      onSubmit={(event) => {
        event.preventDefault();
        onDone(cleanTitle(title));
      }}
      onKeyDown={(event) => {
        if (event.key !== "Escape") return;
        // This Escape is for the name, not the chat.
        event.stopPropagation();
        onDone(null);
      }}
    >
      <input
        ref={input}
        aria-label="Conversation name"
        value={title}
        maxLength={MAX_TITLE_CHARS}
        onChange={(event) => setTitle(event.target.value)}
        className="min-h-[36px] min-w-0 flex-1 rounded-[var(--radius-control)] border border-line-strong bg-surface px-2 text-[13px] text-ink"
      />
      <button type="submit" aria-label="Save name" title="Save" className={iconButton}>
        <Icon name="check" className="text-[12px]" />
      </button>
      <button type="button" onClick={() => onDone(null)} aria-label="Cancel renaming" title="Cancel" className={iconButton}>
        <Icon name="close" className="text-[12px]" />
      </button>
    </form>
  );
}

function Delete({ c, onKeep, onDelete }: { c: Conversation; onKeep: () => void; onDelete: () => void }) {
  const keep = useRef<HTMLButtonElement | null>(null);
  useEffect(() => keep.current?.focus(), []);
  return (
    <div
      role="group"
      aria-label={`Delete ${c.title}`}
      className="my-1 rounded-[10px] border border-line bg-surface p-3"
      onKeyDown={(event) => {
        if (event.key !== "Escape") return;
        event.stopPropagation();
        onKeep();
      }}
    >
      <p id={`delete-${c.id}`} className="text-[13px] leading-relaxed break-words text-ink">
        Delete “{c.title}”? This can't be undone.
      </p>
      <div className="mt-2 flex gap-2">
        <button type="button" onClick={onDelete} aria-describedby={`delete-${c.id}`} className={danger}>
          Delete
        </button>
        <button ref={keep} type="button" onClick={onKeep} aria-describedby={`delete-${c.id}`} className={secondary}>
          Keep
        </button>
      </div>
    </div>
  );
}
