/** One message in the chat: what the user said, or one of the assistant's
 *  reply types with the actions that belong to it. */

import type { ReactNode } from "react";
import { appHelp } from "../../../shared/help/appHelp";
import { useAssistant } from "../data/assistantStore";
import { getFleet } from "../../../shared/catalog/fleet";
import { useScope } from "../../../shared/scope/scopeStore";
import type { RangeKey } from "../../../shared/time";
import { Icon } from "../../../shared/ui/Icon";
import type { ClarifyOption } from "../data/providers";
import type { Place } from "../domain/control";
import { deleteWords, type Message, type PreviewReply, type Reply } from "../domain/conversation";
import { followUpIdeas, rangeLabel } from "../domain/refine";
import type { PanelSpec } from "../../dashboards/domain/panelSpec";
import { AnswerMessage } from "./AnswerMessage";
import { SOURCE } from "./labels";
import { card, chip, choice, danger, primary, secondary } from "./styles";

export interface MessageActions {
  renderPreview: (spec: PanelSpec, range: RangeKey | null) => ReactNode;
  onAdd: (messageId: string, reply: PreviewReply) => void;
  onUpdate: (messageId: string, reply: PreviewReply) => void;
  onDismiss: (messageId: string) => void;
  onRestore: (messageId: string) => void;
  onShowPanel: (panelId: string) => void;
  onEditPanel: (panelId: string) => void;
  onUndoRange: (range: RangeKey) => void;
  onChooseReading: (messageId: string, option: ClarifyOption) => void;
  onChoosePanel: (messageId: string, panelId: string) => void;
  onChooseMove: (messageId: string, go: Partial<Place>) => void;
  onDelete: (messageId: string) => void;
  onKeep: (messageId: string) => void;
  canUndo: (reply: Reply) => boolean;
  onUndo: (messageId: string) => void;
  onSay: (text: string) => void;
  onShowAsPanel: (messageId: string) => void;
  /** An answer's words, once its data is in. */
  onSpoken: (messageId: string, words: string) => void;
}

interface Props {
  message: Message;
  /** The one preview drawn as a live chart. */
  live: boolean;
  /** The last message in the conversation. */
  latest: boolean;
  busy: boolean;
  panelIds: ReadonlySet<string>;
  actions: MessageActions;
}

export function AssistantMessage(props: Props) {
  const { message, busy, actions } = props;
  const explain = useAssistant((x) => x.explain);
  if (message.role === "user") {
    return (
      <li className="self-end max-w-[88%] rounded-[12px] rounded-br-[4px] bg-accent-weak px-3 py-2 text-[13px] leading-relaxed break-words text-ink">
        <span className="sr-only">You said: </span>
        {message.text}
      </li>
    );
  }

  const { reply } = message;
  if (reply.type === "text") {
    return (
      <li className="text-[13px] leading-relaxed text-ink">
        {reply.text}
        {props.latest && reply.ideas && reply.ideas.length > 0 && (
          <ul className="mt-2 flex flex-wrap gap-1.5" aria-label="Try one of these">
            {reply.ideas.map((idea) => (
              <li key={idea}>
                <button type="button" disabled={busy} onClick={() => actions.onSay(idea)} className={chip}>
                  {idea}
                </button>
              </li>
            ))}
          </ul>
        )}
      </li>
    );
  }

  if (reply.type === "answer") return <AnswerMessage id={message.id} reply={reply} busy={busy} latest={props.latest} actions={actions} />;

  if (reply.type === "preview") return <Preview {...props} id={message.id} reply={reply} />;

  if (reply.type === "guide") {
    const chip = "min-h-[36px] rounded-[var(--radius-control)] border border-line-strong bg-surface px-3 text-left text-[13px] text-ink hover:bg-sunken";
    const { topicId, lessonId } = reply;
    return (
      <li className="rounded-[var(--radius-control)] bg-sunken p-3 text-[13px] leading-relaxed text-ink">
        <p className="font-semibold">{reply.title}</p>
        <p className="mt-1">{reply.text}</p>
        <div className="mt-2 flex flex-wrap gap-1.5">
          {topicId && reply.canShow && (
            <button type="button" className={chip} onClick={() => appHelp()?.show(topicId)}>
              Show me
            </button>
          )}
          {lessonId && (
            <button type="button" className={chip} onClick={() => appHelp()?.start(lessonId)}>
              Walk me through it
            </button>
          )}
          {reply.more.map((m) => (
            <button key={m.id} type="button" className={chip} onClick={() => void explain(m.id)}>
              {m.title}
            </button>
          ))}
        </div>
      </li>
    );
  }

  if (reply.type === "moved") {
    return (
      <li className={card}>
        {reply.undone ? (
          <p className="text-[13px] leading-relaxed text-muted">Undone: {reply.changes.join(", ")}</p>
        ) : (
          <ul aria-label="Done">
            {reply.changes.map((c) => (
              <li key={c} className="text-[13px] leading-relaxed text-ink">
                <Icon name="check" className="mr-1.5 text-[11px] text-ok-ink" />
                {c}
              </li>
            ))}
          </ul>
        )}
        {reply.notes.map((n) => (
          <p key={n} className="mt-1.5 rounded-[8px] bg-warn/15 px-2.5 py-1.5 text-[12px] leading-relaxed text-warn-ink">
            {n}
          </p>
        ))}
        <Undo spaced id={message.id} reply={reply} what={reply.changes.join(", ")} busy={busy} actions={actions} />
      </li>
    );
  }

  if (reply.type === "delete") {
    const gone = reply.status === "open" && !props.panelIds.has(reply.panel.id);
    return (
      <li className={card}>
        <p className={"text-[13px] leading-relaxed " + (reply.status === "open" || reply.status === "deleted" ? "text-ink" : "text-muted")}>{deleteWords(reply)}</p>
        {gone && <p className="mt-1 text-[12px] text-muted">It is not on the dashboard you have open.</p>}
        {reply.status === "open" && !gone && (
          <div className="mt-2 flex flex-wrap gap-2">
            <button type="button" disabled={busy} onClick={() => actions.onDelete(message.id)} className={danger}>
              Delete panel
              <span className="sr-only">: {reply.panel.title}</span>
            </button>
            <button type="button" disabled={busy} onClick={() => actions.onKeep(message.id)} className={secondary}>
              Keep it
            </button>
          </div>
        )}
        <Undo spaced id={message.id} reply={reply} what={`deleting ${reply.panel.title}`} busy={busy} actions={actions} />
      </li>
    );
  }

  const options =
    reply.type === "where"
      ? reply.options.map((o) => ({ key: o.label, label: o.label, pick: () => actions.onChooseMove(message.id, o.go) }))
      : reply.type === "question"
      ? reply.options.map((o) => ({ key: `${o.stream}.${o.field}`, label: o.label, pick: () => actions.onChooseReading(message.id, o) }))
      : reply.panels.map((p) => ({ key: p.id, label: p.title, pick: () => actions.onChoosePanel(message.id, p.id) }));
  return (
    <li>
      <p className="text-[13px] leading-relaxed text-ink">{reply.question}</p>
      <ul className="mt-2 flex flex-wrap gap-1.5" aria-label="Choices">
        {options.map((o) => (
          <li key={o.key}>
            <button type="button" disabled={reply.answered || busy} onClick={o.pick} className={choice}>
              {o.label}
            </button>
          </li>
        ))}
      </ul>
    </li>
  );
}

/** Shown only while undoing would undo this and nothing since. */
function Undo({ id, reply, what, busy, spaced = false, actions }: { id: string; spaced?: boolean; reply: Reply; what: string; busy: boolean; actions: MessageActions }) {
  if (!actions.canUndo(reply)) return null;
  return (
    <button type="button" disabled={busy} onClick={() => actions.onUndo(id)} aria-label={`Undo ${what}`} className={secondary + (spaced ? " mt-2" : "")}>
      Undo
    </button>
  );
}

function Preview({ id, reply, live, busy, panelIds, actions }: Props & { id: string; reply: PreviewReply }) {
  const fleetId = useScope((s) => s.fleetId);
  const deviceId = useScope((s) => s.deviceId);
  const region = useScope((s) => s.region);
  const range = useScope((s) => s.range);
  const { spec } = reply;

  if (reply.status === "added" || reply.status === "updated") {
    const saved = reply.savedId !== null && panelIds.has(reply.savedId) ? reply.savedId : null;
    return (
      <li className={card}>
        <p className="text-[13px] leading-relaxed text-ink">
          <Icon name="check" className="mr-1 text-[11px] text-ok-ink" />
          {reply.status === "added" ? `Added “${spec.title}” to the dashboard.` : `Updated “${spec.title}”.`}
          {!saved && " It is not on the dashboard you have open."}
        </p>
        {/* Gone once the range moves again: Undo would then undo something else. */}
        {reply.rangeBefore && reply.range === range && (
          <p className="mt-2 flex flex-wrap items-center gap-2 text-[12px] text-ink">
            The whole dashboard now shows the {rangeLabel(range)}.
            <button type="button" aria-label="Undo time range" onClick={() => reply.rangeBefore && actions.onUndoRange(reply.rangeBefore)} className={chip}>
              Undo
            </button>
          </p>
        )}
        {saved && (
          <div className="mt-2 flex flex-wrap gap-2">
            <button type="button" onClick={() => actions.onShowPanel(saved)} className={secondary}>
              Show panel
            </button>
            <button type="button" onClick={() => actions.onEditPanel(saved)} className={secondary}>
              Edit details
            </button>
            <Undo id={id} reply={reply} what={`${reply.status === "added" ? "adding" : "updating"} ${spec.title}`} busy={busy} actions={actions} />
          </div>
        )}
      </li>
    );
  }

  if (!live) {
    return (
      <li className="flex items-center gap-2 rounded-[10px] border border-line px-3 py-1.5 text-[12px] text-muted">
        <span className="min-w-0 flex-1 truncate" title={spec.title}>
          {reply.status === "dismissed" ? "Set aside" : reply.status === "undone" ? "Undone" : "Earlier preview"}: {spec.title}
          {reply.changes.length > 0 && ` · ${reply.changes.join(", ")}`}
        </span>
        <button type="button" disabled={busy} onClick={() => actions.onRestore(id)} aria-label={`Restore ${spec.title}`} className={chip}>
          Restore
        </button>
      </li>
    );
  }

  const targetHere = reply.targetId !== null && panelIds.has(reply.targetId);
  const shownRange = reply.range ?? range;
  const scope = [getFleet(fleetId)?.name, deviceId ?? region, rangeLabel(shownRange)].filter(Boolean).join(" · ");
  return (
    <li className="rounded-[12px] border border-line-strong bg-surface p-3">
      <p className="text-[13px] leading-relaxed text-ink">{targetHere ? "This is how the panel would look:" : "Here is a preview:"}</p>
      {reply.changes.length > 0 && (
        <ul className="mt-1.5 flex flex-wrap gap-1.5" aria-label="Changes">
          {reply.changes.map((c) => (
            <li key={c} className="rounded-full bg-accent-weak px-2.5 py-1 text-[12px] text-ink">
              {c}
            </li>
          ))}
        </ul>
      )}
      {reply.notes.length > 0 && (
        <ul className="mt-1.5 flex flex-col gap-1" aria-label="How this was read">
          {reply.notes.map((n) => (
            <li key={n} className="rounded-[8px] bg-warn/15 px-2.5 py-1.5 text-[12px] leading-relaxed text-warn-ink">
              {n}
            </li>
          ))}
        </ul>
      )}
      <div className={"mt-2 " + (spec.viz === "map" ? "h-[340px] group-data-full/chat:h-[440px]" : "h-[300px] group-data-full/chat:h-[380px]")}>{actions.renderPreview(spec, reply.range)}</div>
      <p className="mt-2 text-[12px] text-muted">{scope}</p>
      {reply.range && reply.range !== range && (
        <p className="mt-1 text-[12px] leading-relaxed text-ink">Saving this also moves the whole dashboard to the {rangeLabel(reply.range)}.</p>
      )}

      <div className="mt-2.5 flex flex-wrap gap-2">
        {targetHere ? (
          <>
            <button type="button" disabled={busy} onClick={() => actions.onUpdate(id, reply)} className={primary}>
              Update panel
            </button>
            <button type="button" disabled={busy} onClick={() => actions.onAdd(id, reply)} className={secondary}>
              Add as new
            </button>
          </>
        ) : (
          <button type="button" data-guide="add-preview" disabled={busy} onClick={() => actions.onAdd(id, reply)} className={primary}>
            Add to dashboard
            <span className="sr-only">: {spec.title}</span>
          </button>
        )}
        <button type="button" disabled={busy} onClick={() => actions.onDismiss(id)} className={secondary}>
          Discard
        </button>
      </div>

      <ul className="mt-2.5 flex flex-wrap gap-1.5" aria-label="Ways to refine it">
        {followUpIdeas(spec, shownRange, fleetId).map((idea) => (
          <li key={idea}>
            <button type="button" disabled={busy} onClick={() => actions.onSay(idea)} className={chip}>
              {idea}
            </button>
          </li>
        ))}
      </ul>
      <p className="mt-2 text-[12px] text-muted">{SOURCE[reply.source]}</p>
    </li>
  );
}
