/**
 * The assistant, docked beside the dashboard.
 *
 * The dashboard's own page hands in what the assistant may do to it (see
 * AssistantHost), so this feature never touches the dashboard store. Nothing it
 * shows is on the dashboard until the user presses Add or Update.
 *
 * Loaded on first open: most visits never need it.
 */

import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { appHelp } from "../../../shared/help/appHelp";
import { useUi } from "../../../app/uiStore";
import type { PanelSpec } from "../../dashboards/domain/panelSpec";
import { useScope } from "../../../shared/scope/scopeStore";
import type { RangeKey } from "../../../shared/time";
import { helpTarget } from "../../../shared/help/targets";
import { Icon } from "../../../shared/ui/Icon";
import { useAssistant, type DashboardActions, type DashboardContext } from "../data/assistantStore";
import { checkModel, useModelStatus } from "../data/modelStatus";
import type { DashboardInfo } from "../domain/control";
import { canUndo, resolveSubject, spokenReply, type PreviewReply } from "../domain/conversation";
import { questionsFor, suggestionsFor } from "../domain/suggestions";
import { AssistantMessage, type MessageActions } from "./AssistantMessage";
import { ConversationList } from "./ConversationList";
import { PRIVACY_NOTE } from "./labels";

export interface AssistantDockProps {
  panels: readonly PanelSpec[];
  dashboards: readonly DashboardInfo[];
  dashboardId: string;
  /** What a message may do to the dashboard. */
  can: DashboardActions;
  /** Too narrow to dock: the chat covers the page instead. */
  overlay: boolean;
  /** Out of sight and out of the tab order, without losing its place: the
   *  panel editor is using the same side of the page. */
  covered: boolean;
  renderPreview: (spec: PanelSpec, range: RangeKey | null) => ReactNode;
  onAdd: (spec: PanelSpec) => void;
  onEdit: (panelId: string) => void;
  onShow: (panelId: string) => void;
}

/** How close to the end still counts as reading the latest message. */
const NEAR_END_PX = 80;
const headerButton = "grid size-[36px] shrink-0 place-items-center rounded-[var(--radius-control)] text-muted hover:bg-sunken hover:text-ink";

export function AssistantDock({ panels, dashboards, dashboardId, can, overlay, covered, renderPreview, onAdd, onEdit, onShow }: AssistantDockProps) {
  const fleetId = useScope((s) => s.fleetId);
  const range = useScope((s) => s.range);
  const region = useScope((s) => s.region);
  const deviceId = useScope((s) => s.deviceId);
  const setRange = useScope((s) => s.setRange);
  const view = useUi((s) => s.dashView);
  const request = useUi((s) => s.assistantRequest);
  const takeRequest = useUi((s) => s.takeAssistantRequest);
  const close = useUi((s) => s.closeAssistant);
  const expanded = useUi((s) => s.assistantExpanded);
  const setExpanded = useUi((s) => s.setAssistantExpanded);
  // A chat that covers the page has no second size.
  const full = expanded && !overlay;

  const conversation = useAssistant((s) => s.conversation);
  const busy = useAssistant((s) => s.busy);
  const draft = useAssistant((s) => s.draft);
  const setDraft = useAssistant((s) => s.setDraft);
  const hydrate = useAssistant((s) => s.hydrate);
  const modelOn = useModelStatus((s) => s.on);
  const send = useAssistant((s) => s.send);
  const stop = useAssistant((s) => s.stop);
  const settle = useAssistant((s) => s.settle);
  const restore = useAssistant((s) => s.restore);
  const investigate = useAssistant((s) => s.investigate);
  const showAsPanel = useAssistant((s) => s.showAsPanel);
  const chooseReading = useAssistant((s) => s.chooseReading);
  const choosePanel = useAssistant((s) => s.choosePanel);
  const chooseMove = useAssistant((s) => s.chooseMove);
  const deletePanel = useAssistant((s) => s.deletePanel);
  const keepPanel = useAssistant((s) => s.keepPanel);
  const undo = useAssistant((s) => s.undo);
  const clearSubject = useAssistant((s) => s.clearSubject);
  const newConversation = useAssistant((s) => s.newConversation);

  const inputRef = useRef<HTMLTextAreaElement | null>(null);
  const logRef = useRef<HTMLDivElement | null>(null);
  const [showIdeas, setShowIdeas] = useState(false);
  // Where the chat covers the page, the list takes the conversation's place.
  const [listing, setListing] = useState(false);
  const showList = overlay && listing;
  // Follow new messages only for a reader who is already at the end. For one who
  // has scrolled up, remember how much they had seen, to offer the way back.
  const nearEnd = useRef(true);
  const [answered, setAnswered] = useState<{ id: string; words: string } | null>(null);
  const [leftAt, setLeftAt] = useState<number | null>(null);

  const ctx = useMemo<DashboardContext>(
    () => ({ place: { dashboardId, view, fleetId, region, deviceId, range }, dashboards, panels, actions: can }),
    [dashboardId, view, fleetId, region, deviceId, range, dashboards, panels, can],
  );
  const panelIds = useMemo(() => new Set(panels.map((p) => p.id)), [panels]);
  const subject = resolveSubject(conversation, panels);

  const focusInput = useCallback(() => inputRef.current?.focus({ preventScroll: true }), []);
  const say = useCallback(
    (text: string) => {
      setShowIdeas(false);
      focusInput();
      // Sending is a wish to see the answer, wherever the reader had scrolled.
      nearEnd.current = true;
      setLeftAt(null);
      void send(text, ctx);
    },
    [send, ctx, focusInput],
  );

  // Where focus goes back to. The ask bar is unmounted while the chat is open,
  // so when it was the opener the new one takes the focus instead.
  const opener = useRef<Element | null>(null);
  useEffect(() => {
    opener.current = document.activeElement;
    void hydrate();
    checkModel();
    return () => {
      const back = opener.current;
      requestAnimationFrame(() => {
        // Closed by something that has already moved focus on: leave it there.
        if (document.activeElement && document.activeElement !== document.body) return;
        if (back instanceof HTMLElement && back.isConnected && back !== document.body) back.focus();
        else document.getElementById("ask")?.focus();
      });
    };
  }, [hydrate]);

  // Whatever opened the chat may have come with a message, or be the New panel
  // button. Taken once, so a remount cannot send it twice.
  useEffect(() => {
    if (!request) return;
    const taken = takeRequest();
    if (!taken) return;
    focusInput();
    // Once the saved conversation is back, since both act on it.
    void hydrate().then(() => {
      setListing(false);
      if (taken.newPanel) {
        setShowIdeas(true);
        if (useAssistant.getState().conversation.subject) clearSubject();
      }
      if (taken.investigate) {
        nearEnd.current = true;
        setLeftAt(null);
        investigate(taken.investigate, ctx);
      }
      if (taken.prompt) say(taken.prompt);
    });
  }, [request, takeRequest, focusInput, hydrate, clearSubject, investigate, ctx, say]);

  const count = conversation.messages.length;
  useEffect(() => {
    const log = logRef.current;
    if (log && nearEnd.current) log.scrollTop = log.scrollHeight;
    // And again when an answer fills in, which makes the last message taller.
  }, [count, busy, showIdeas, answered, conversation.id, full, showList]);
  const unread = leftAt !== null && count > leftAt;

  const last = conversation.messages.at(-1);
  // Spoken from here, not by the log itself: a live chart in the log changes
  // every few seconds, and each change would be read out.
  // An answer's words exist only once its readings are in, so it reports them.
  const onSpoken = useCallback((id: string, words: string) => setAnswered({ id, words }), []);
  const announcement = busy ? "Reading your request" : last?.role !== "assistant" ? "" : answered?.id === last.id ? answered.words : spokenReply(last.reply);

  const save = (messageId: string, reply: PreviewReply, status: "added" | "updated") => {
    const specBefore = status === "updated" ? (panels.find((p) => p.id === reply.targetId) ?? null) : null;
    if (status === "updated" && reply.targetId) can.update(reply.targetId, reply.spec);
    else onAdd(reply.spec);
    const moves = reply.range !== null && reply.range !== range;
    if (moves && reply.range) setRange(reply.range);
    settle(messageId, { status, savedId: status === "updated" && reply.targetId ? reply.targetId : reply.spec.id, rangeBefore: moves ? range : null, specBefore });
    // The chat covers the page here, so step aside for the panel to be seen.
    if (overlay) close();
    else focusInput();
  };

  /** Back to where the panels are. */
  const showDashboard = () => {
    if (overlay) close();
    else setExpanded(false);
  };
  const startAtEnd = () => {
    nearEnd.current = true;
    setLeftAt(null);
    setShowIdeas(false);
    setListing(false);
    // After the box is on the page again, where the list had taken its place.
    requestAnimationFrame(focusInput);
  };
  const startNew = () => {
    newConversation();
    startAtEnd();
  };

  const actions: MessageActions = {
    renderPreview,
    onAdd: (id, reply) => save(id, reply, "added"),
    onUpdate: (id, reply) => save(id, reply, "updated"),
    onDismiss: (id) => {
      settle(id, { status: "dismissed" });
      focusInput();
    },
    onRestore: (id) => {
      restore(id);
      focusInput();
    },
    onShowPanel: (id) => {
      showDashboard();
      onShow(id);
    },
    onEditPanel: (id) => {
      showDashboard();
      onEdit(id);
    },
    onUndoRange: (before) => {
      setRange(before);
      focusInput();
    },
    onChooseReading: (id, option) => {
      chooseReading(id, option, ctx);
      focusInput();
    },
    onChoosePanel: (id, panelId) => {
      void choosePanel(id, panelId, ctx);
      focusInput();
    },
    onChooseMove: (id, go) => {
      chooseMove(id, go, ctx);
      focusInput();
    },
    onDelete: (id) => {
      deletePanel(id, ctx);
      focusInput();
    },
    onKeep: (id) => {
      keepPanel(id);
      focusInput();
    },
    canUndo: (reply) => canUndo(reply, ctx),
    onUndo: (id) => {
      undo(id, ctx);
      focusInput();
    },
    onSay: say,
    onShowAsPanel: (id) => {
      nearEnd.current = true;
      showAsPanel(id, ctx);
      focusInput();
    },
    onSpoken,
  };

  const empty = count === 0;
  const submit = () => {
    if (busy || !draft.trim()) return;
    say(draft);
    setDraft("");
  };

  return (
    <aside
      id="assistant"
      data-full={full || undefined}
      aria-label="Assistant"
      onKeyDown={(event) => {
        if (event.key !== "Escape") return;
        event.stopPropagation();
        if (busy) stop();
        else close();
      }}
      className={
        "group/chat fixed inset-y-0 right-0 z-20 flex flex-col border-l border-line bg-canvas text-ink " +
        (overlay ? "left-[64px] max-sm:left-0" : full ? "left-[var(--sidebar-width,64px)]" : "w-[380px] shadow-[-8px_0_24px_rgba(11,11,11,0.06)]") +
        (covered ? " invisible" : "")
      }
    >
      <header className="flex shrink-0 items-center gap-1 border-b border-line px-4 py-3">
        <h2 className="min-w-0 flex-1 truncate text-[15px] font-semibold first-letter:uppercase" title={empty ? undefined : conversation.title}>
          {showList ? "Conversations" : empty ? "Assistant" : conversation.title}
        </h2>
        {/* In the full view the list beside it has its own. */}
        {!empty && !full && !showList && (
          <button type="button" onClick={startNew} aria-label="New conversation" title="New conversation" className={headerButton}>
            <Icon name="add" className="text-[14px]" />
          </button>
        )}
        {overlay ? (
          <button type="button" onClick={() => setListing(!listing)} aria-expanded={showList} aria-label="Conversation history" title={showList ? "Back to the conversation" : "Conversation history"} className={headerButton}>
            <Icon name={showList ? "chevronLeft" : "clock"} className="text-[14px]" />
          </button>
        ) : (
          <button type="button" onClick={() => setExpanded(!expanded)} aria-expanded={full} aria-label="Expand assistant" title={full ? "Dock beside the dashboard" : "Expand, with conversation history"} className={headerButton}>
            <Icon name={full ? "compress" : "expand"} className="text-[14px]" />
          </button>
        )}
        <button
          type="button"
          onClick={close}
          aria-label="Close assistant"
          title="Close"
          className={headerButton}
        >
          <Icon name="close" className="text-[14px]" />
        </button>
      </header>

      {showList && (
        <div className="min-h-0 flex-1">
          <ConversationList onOpened={startAtEnd} onNew={startNew} />
        </div>
      )}
      <div className={showList ? "hidden" : "flex min-h-0 flex-1"}>
        {full && (
          <div className="w-[264px] shrink-0 border-r border-line">
            <ConversationList onOpened={startAtEnd} onNew={startNew} />
          </div>
        )}
        <div className="flex min-w-0 flex-1 flex-col">
          <div className="relative min-h-0 flex-1">
            <div
              ref={logRef}
              role="log"
              aria-label="Conversation"
              aria-live="off"
              aria-busy={busy}
              tabIndex={0}
              onScroll={(event) => {
                const el = event.currentTarget;
                nearEnd.current = el.scrollHeight - el.scrollTop - el.clientHeight < NEAR_END_PX;
                if (nearEnd.current) setLeftAt(null);
                else setLeftAt((before) => before ?? count);
              }}
              className="h-full overflow-y-auto overscroll-contain px-4 py-4 [scrollbar-width:thin]"
            >
              {empty && (
                <div className="mx-auto w-full max-w-[760px]">
                  <p className="text-[13px] leading-relaxed text-ink">Ask about this dashboard, or describe a panel and refine it here. Nothing is added until you choose Add.</p>
                  <p className="mt-1 text-[13px] leading-relaxed text-muted">You can also say “last 24 hours”, “open Battery Health” or “delete the speed panel”. Everything can be undone.</p>
                  <div className="mt-2 flex flex-wrap gap-1.5">
                    <button type="button" onClick={() => appHelp()?.walk()} className="min-h-[36px] rounded-[var(--radius-control)] border border-accent bg-surface px-3 text-[13px] font-medium text-accent-text hover:bg-sunken">
                      Walk me through it
                    </button>
                    <button type="button" onClick={() => appHelp()?.pick()} className="min-h-[36px] rounded-[var(--radius-control)] border border-line-strong bg-surface px-3 text-[13px] text-ink hover:bg-sunken">
                      What is this?
                    </button>
                  </div>
                </div>
              )}
              <ol className="mx-auto flex w-full max-w-[760px] flex-col gap-3">
                {conversation.messages.map((message) => (
                  <AssistantMessage key={message.id} message={message} live={message.id === conversation.liveId} latest={message.id === last?.id} busy={busy} panelIds={panelIds} actions={actions} />
                ))}
              </ol>
              {busy && <p className="mx-auto mt-3 w-full max-w-[760px] animate-pulse text-[13px] text-muted motion-reduce:animate-none">Reading your request…</p>}
              {(empty || showIdeas) && !busy && (
                <ul className="mx-auto mt-3 flex w-full max-w-[760px] flex-col items-start gap-1.5" aria-label="Suggestions">
                  {/* New panel was pressed: only panels. Otherwise questions too. */}
                  {[...(showIdeas ? [] : questionsFor(fleetId)), ...suggestionsFor(fleetId).slice(0, showIdeas ? undefined : 2)].map((s) => (
                    <li key={s}>
                      <button type="button" onClick={() => say(s)} className="min-h-[36px] rounded-[var(--radius-control)] border border-line-strong bg-surface px-3 text-left text-[13px] text-ink hover:bg-sunken">
                        {s}
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </div>
            {unread && (
              <button
                type="button"
                onClick={() => {
                  const log = logRef.current;
                  if (log) log.scrollTop = log.scrollHeight;
                  nearEnd.current = true;
                  setLeftAt(null);
                  focusInput();
                }}
                className="absolute bottom-3 left-1/2 min-h-[36px] -translate-x-1/2 rounded-full bg-accent px-4 text-[12px] font-medium text-accent-ink"
              >
                New reply
              </button>
            )}
          </div>

          <p role="status" className="sr-only">
            {announcement}
          </p>

          <form
            onSubmit={(event) => {
              event.preventDefault();
              submit();
            }}
            className="shrink-0 border-t border-line px-4 pt-3 pb-4"
          >
            <div className="mx-auto w-full max-w-[760px]">
              {subject && (
                <p className="mb-2 flex items-center gap-1 text-[12px] text-muted">
                  <span className="min-w-0 truncate">
                    About: <span className="text-ink">{subject.spec.title}</span>
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      clearSubject();
                      focusInput();
                    }}
                    aria-label={`Stop talking about ${subject.spec.title}`}
                    className="grid size-[28px] shrink-0 place-items-center rounded text-muted hover:text-ink"
                  >
                    <Icon name="close" className="text-[10px]" />
                  </button>
                </p>
              )}
              <div className="flex items-end gap-2">
                <label className="sr-only" htmlFor="assistant-message">
                  Message
                </label>
                <textarea
                  id="assistant-message"
                  {...helpTarget("ask")}
                  ref={inputRef}
                  rows={draft.includes("\n") || draft.length > 42 ? 3 : 1}
                  value={draft}
                  maxLength={400}
                  onChange={(e) => setDraft(e.target.value)}
                  onKeyDown={(event) => {
                    // The Enter that accepts a suggested word in an IME is not a send.
                    if (event.key !== "Enter" || event.shiftKey || event.nativeEvent.isComposing) return;
                    event.preventDefault();
                    submit();
                  }}
                  placeholder={subject ? "Refine this panel or ask about it" : "Ask a question or describe a panel"}
                  className="min-h-[44px] min-w-0 flex-1 resize-none rounded-[var(--radius-control)] border border-line-strong bg-surface px-3 py-[11px] text-[14px] leading-[20px] text-ink placeholder:text-muted"
                />
                {busy ? (
                  <button type="button" onClick={() => { stop(); focusInput(); }} aria-label="Stop" title="Stop" className="grid size-[44px] shrink-0 place-items-center rounded-[var(--radius-control)] border border-line-strong bg-surface text-ink hover:bg-sunken">
                    <Icon name="stop" className="text-[13px]" />
                  </button>
                ) : (
                  <button
                    type="submit"
                    disabled={!draft.trim()}
                    aria-label="Send message"
                    title="Send"
                    className="grid size-[44px] shrink-0 place-items-center rounded-[var(--radius-control)] bg-accent text-accent-ink disabled:bg-sunken disabled:text-muted"
                  >
                    <Icon name="send" className="text-[14px]" />
                  </button>
                )}
              </div>
              {modelOn && <p className="mt-2 text-[12px] leading-relaxed text-muted">{PRIVACY_NOTE}</p>}
            </div>
          </form>
        </div>
      </div>
    </aside>
  );
}
