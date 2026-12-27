/**
 * Assistant store: the open conversation, the saved ones, and the request in
 * flight. The dashboard is not in here; each action is given what it needs to
 * know about it, because features do not import each other's data.
 */

import { create } from "zustand";
import { showErrorToast } from "../../../shared/ui/errorToast";
import type { PanelSpec } from "../../dashboards/domain/panelSpec";
import { describeMove, placeBefore, readDelete, type Place } from "../domain/control";
import {
  addReply,
  addUserMessage,
  canUndo,
  emptyConversation,
  findReply,
  lastDeed,
  markAnswered,
  markUndone,
  resolveSubject,
  restorePreview,
  settleDelete,
  settlePreview,
  type Conversation,
  type DashboardState,
  type RemovedPanel,
  type Reply,
} from "../domain/conversation";
import { buildModelRequest } from "../domain/modelRequest";
import { loadConversations, saveConversations } from "./conversationStorage";
import { appHelp } from "../../../shared/help/appHelp";
import { askModel } from "./model";
import { useModelStatus } from "./modelStatus";
import type { ClarifyOption } from "./providers";
import { answerQuestion, confirmDelete, investigate, isUndo, move, respond, showAsPanel } from "./respond";

/** What the assistant may do to the dashboard, supplied by the page that owns it. */
export interface DashboardActions {
  go: (place: Place) => void;
  /** Null when nothing was deleted. */
  remove: (panelId: string) => RemovedPanel | null;
  putBack: (removed: RemovedPanel) => boolean;
  update: (panelId: string, spec: PanelSpec) => void;
}

export interface DashboardContext extends DashboardState {
  actions: DashboardActions;
}

interface AssistantState {
  conversation: Conversation;
  /** Every saved conversation but the open one. */
  others: Conversation[];
  busy: boolean;
  /** What is typed but not sent. Kept here so closing the chat does not lose it. */
  draft: string;

  hydrate: () => Promise<void>;
  setDraft: (draft: string) => void;
  /** For the guide's practice copy: a blank conversation that is not saved. */
  startPractice: () => void;
  endPractice: () => void;
  /** Answers about a Help topic or lesson the user picked. */
  explain: (id: string) => Promise<void>;
  send: (text: string, ctx: DashboardContext) => Promise<void>;
  /** The Investigate button on a panel. */
  investigate: (panelId: string, ctx: DashboardContext) => void;
  /** Previews the panel behind an answer. */
  showAsPanel: (messageId: string, ctx: DashboardContext) => void;
  chooseReading: (messageId: string, option: ClarifyOption, ctx: DashboardContext) => void;
  choosePanel: (messageId: string, panelId: string, ctx: DashboardContext) => Promise<void>;
  chooseMove: (messageId: string, go: Partial<Place>, ctx: DashboardContext) => void;
  /** The click a deletion waits for. */
  deletePanel: (messageId: string, ctx: DashboardContext) => void;
  keepPanel: (messageId: string) => void;
  undo: (messageId: string, ctx: DashboardContext) => void;
  stop: () => void;
  settle: (messageId: string, outcome: Parameters<typeof settlePreview>[2]) => void;
  restore: (messageId: string) => void;
  clearSubject: () => void;
  newConversation: () => void;
  openConversation: (id: string) => void;
  renameConversation: (id: string, title: string) => void;
  deleteConversation: (id: string) => void;
}

const YES = /^(yes|yep|ok(ay)?|sure|confirm|delete( (it|this|that))?|do it)[\s.!]*$/i;
const NO = /^(no|nope|cancel|keep( (it|this|that))?|don't|never ?mind)[\s.!]*$/i;

/** The option a typed answer names, if it names exactly one. */
function typedChoice<T>(answer: string, options: readonly T[], label: (option: T) => string): T | null {
  const wanted = answer.toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
  if (!wanted) return null;
  const plain = (o: T) => label(o).toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
  const exact = options.filter((o) => plain(o) === wanted);
  const hits = exact.length > 0 ? exact : options.filter((o) => plain(o).includes(wanted));
  return hits.length === 1 ? hits[0]! : null;
}

export const useAssistant = create<AssistantState>((set, get) => {
  /** Set aside while the guide's practice copy is open; nothing is saved then. */
  let kept: Pick<AssistantState, "conversation" | "others"> | null = null;

  let inFlight: AbortController | null = null;
  let loading: Promise<void> | null = null;

  const update = (conversation: Conversation, others = get().others) => {
    set({ conversation, others });
    if (!kept) saveConversations({ conversations: [conversation, ...others], activeId: conversation.id });
  };
  /** The other conversations, with the open one put among them. */
  const setAside = () => {
    const { conversation, others } = get();
    return conversation.messages.length > 0 ? [conversation, ...others] : others;
  };

  /** Runs a request, unless it is stopped or the conversation moves on first. */
  const answerWith = async (ctx: DashboardContext, run: (signal: AbortSignal) => Promise<Reply>) => {
    inFlight?.abort();
    const controller = new AbortController();
    inFlight = controller;
    set({ busy: true });
    let reply: Reply;
    try {
      reply = await run(controller.signal);
    } catch {
      reply = { type: "text", text: "That request failed before it finished. Nothing was changed. Try sending it again." };
    }
    if (controller.signal.aborted) return;
    inFlight = null;
    set({ busy: false });
    finish(get().conversation, reply, ctx);
  };

  /** A move happens at once, and only here, so a stopped request moves nothing. */
  const finish = (conversation: Conversation, reply: Reply, ctx: DashboardContext) => {
    if (reply.type === "moved") ctx.actions.go(reply.after);
    update(addReply(conversation, reply));
  };

  const undoLatest = (said: Conversation, ctx: DashboardContext): Conversation | null => {
    const deed = lastDeed(said);
    if (!deed) return null;
    const { id, reply } = deed;
    const answer = (words: string) => addReply(get().conversation, { type: "text", text: words });
    if (!canUndo(reply, ctx)) {
      const elsewhere = reply.type === "delete" && reply.dashboard.id !== ctx.place.dashboardId;
      return answer(elsewhere ? `Open ${reply.dashboard.name} first, then undo.` : "That can't be undone any more, because it has been changed since.");
    }
    get().undo(id, ctx);
    if (reply.type === "moved") return answer(["Undone.", ...describeMove(reply.after, reply.before, ctx.dashboards).map((c) => `${c}.`)].join(" "));
    if (reply.type === "delete") return answer(`Undone. “${reply.panel.title}” is back where it was.`);
    if (reply.type !== "preview") return null;
    return answer(reply.status === "added" ? `Undone. “${reply.spec.title}” is off the dashboard. Choose Restore to see it again.` : `Undone. “${reply.specBefore?.title ?? reply.spec.title}” is as it was.`);
  };

  const cancel = () => {
    inFlight?.abort();
    inFlight = null;
    set({ busy: false });
  };

  return {
    conversation: emptyConversation(),
    others: [],
    busy: false,
    draft: "",

    hydrate: () =>
      (loading ??= loadConversations().then(({ conversations, activeId }) => {
        const active = conversations.find((c) => c.id === activeId);
        // Practice shows a blank chat: what was read waits with what was set aside.
        const mine = kept ?? get();
        // Typed before the saved ones arrived: that conversation stays open.
        const keep = mine.conversation.messages.length > 0;
        const read = {
          conversation: active && !keep ? active : mine.conversation,
          others: conversations.filter((c) => keep || c !== active),
        };
        if (kept) kept = read;
        else set(read);
      }).catch(() => {
        // Asked again only from here: every message waits for this, and would
        // otherwise wait for the whole failure each time.
        const run = () => {
          loading = null;
          void get().hydrate();
        };
        showErrorToast({ message: "Your earlier chats could not be loaded. They are not lost, but new messages will not be saved until they load.", action: { label: "Try again", run } });
      })),

    setDraft: (draft) => set({ draft }),

    startPractice: () => {
      if (kept) return;
      cancel();
      const { conversation, others } = get();
      kept = { conversation, others };
      set({ conversation: emptyConversation(), others: [], draft: "" });
    },

    endPractice: () => {
      if (!kept) return;
      cancel();
      set({ ...kept, draft: "" });
      kept = null;
    },

    explain: async (id) => {
      // Saving before the saved ones are read would write over them.
      await get().hydrate();
      const answer = appHelp()?.byId(id);
      if (answer) update(addReply(addUserMessage(get().conversation, answer.title), { type: "guide", ...answer }));
    },

    send: async (text, ctx) => {
      const prompt = text.trim();
      if (!prompt || get().busy) return;
      await get().hydrate();

      const last = get().conversation.messages.at(-1);
      if (last?.role === "assistant" && last.reply.type === "question" && !last.reply.answered) {
        const option = typedChoice(prompt, last.reply.options, (o) => o.label);
        if (option) return get().chooseReading(last.id, option, ctx);
      }
      if (last?.role === "assistant" && last.reply.type === "which" && !last.reply.answered) {
        const panel = typedChoice(prompt, last.reply.panels, (p) => p.title);
        if (panel) return get().choosePanel(last.id, panel.id, ctx);
      }
      if (last?.role === "assistant" && last.reply.type === "where" && !last.reply.answered) {
        const option = typedChoice(prompt, last.reply.options, (o) => o.label);
        if (option) return get().chooseMove(last.id, option.go, ctx);
      }
      if (last?.role === "assistant" && last.reply.type === "delete" && last.reply.status === "open") {
        const said = addUserMessage(get().conversation, prompt);
        if (NO.test(prompt)) return update(addReply(settleDelete(said, last.id, { status: "kept" }), { type: "text", text: "Nothing was deleted." }));
        if (YES.test(prompt)) return update(addReply(said, { type: "text", text: "Use the Delete panel button to confirm. A message alone never deletes anything." }));
      }

      // A question about using the app is answered here, with or without a model.
      const answer = appHelp()?.answer(prompt);
      if (answer) return update(addReply(addUserMessage(get().conversation, prompt), { type: "guide", ...answer }));

      const subject = resolveSubject(get().conversation, ctx.panels);
      update(addUserMessage(get().conversation, prompt));
      if (isUndo(prompt)) {
        const undone = undoLatest(get().conversation, ctx);
        if (undone) return update(undone);
      }
      await answerWith(ctx, (signal) =>
        respond(prompt, { ...ctx, subject }, signal, async () => {
          const request = useModelStatus.getState().on === false ? null : buildModelRequest(get().conversation, { ...ctx, subject });
          if (!request) return { kind: "off" };
          const reply = await askModel(request, signal);
          if (!signal.aborted) useModelStatus.setState({ on: reply.kind !== "off" });
          return reply;
        }),
      );
    },

    investigate: (panelId, ctx) => {
      const panel = ctx.panels.find((p) => p.id === panelId);
      if (!panel) return;
      cancel();
      update(addReply(addUserMessage(get().conversation, `Investigate “${panel.title}”`), investigate(panel, ctx.place)));
    },

    showAsPanel: (messageId, ctx) => {
      const reply = findReply(get().conversation, messageId);
      if (reply?.type === "answer") update(addReply(addUserMessage(get().conversation, "Show as panel"), showAsPanel(reply, ctx.place)));
    },

    chooseReading: (messageId, option, ctx) => {
      const { conversation } = get();
      const asked = findReply(conversation, messageId);
      if (asked?.type !== "question" || asked.answered) return;
      const said = addUserMessage(markAnswered(conversation, messageId), option.label);
      update(addReply(said, answerQuestion(asked, option, ctx.place)));
    },

    choosePanel: async (messageId, panelId, ctx) => {
      const { conversation } = get();
      const asked = findReply(conversation, messageId);
      const spec = ctx.panels.find((p) => p.id === panelId);
      if (asked?.type !== "which" || asked.answered) return;
      if (!spec) return update(addReply(conversation, { type: "text", text: "That panel is no longer on this dashboard." }));
      const said: Conversation = { ...addUserMessage(markAnswered(conversation, messageId), spec.title), subject: { kind: "panel", panelId } };
      if (readDelete(asked.prompt, ctx.panels)) return update(addReply(said, confirmDelete(spec, ctx)));
      update(said);
      // The name was the ambiguous part and is now settled, so "the speed panel"
      // becomes "the panel" before the request is read again.
      const prompt = asked.prompt.replace(/\b(the|my)\s+.+?\s+(panel|chart|graph)\b/i, "$1 $2");
      await answerWith(ctx, (signal) => respond(prompt, { ...ctx, subject: { spec, targetId: spec.id, range: null } }, signal));
    },

    chooseMove: (messageId, go, ctx) => {
      const { conversation } = get();
      const asked = findReply(conversation, messageId);
      if (asked?.type !== "where" || asked.answered) return;
      const label = asked.options.find((o) => o.go === go)?.label ?? "That one";
      finish(addUserMessage(markAnswered(conversation, messageId), label), move(ctx, go), ctx);
    },

    deletePanel: (messageId, ctx) => {
      const asked = findReply(get().conversation, messageId);
      if (asked?.type !== "delete" || asked.status !== "open") return;
      const removed = asked.dashboard.id === ctx.place.dashboardId ? ctx.actions.remove(asked.panel.id) : null;
      if (removed) update(settleDelete(get().conversation, messageId, { status: "deleted", removed }));
      else update(addReply(get().conversation, { type: "text", text: "That panel is no longer on this dashboard. Nothing was deleted." }));
    },

    keepPanel: (messageId) => update(settleDelete(get().conversation, messageId, { status: "kept" })),

    undo: (messageId, ctx) => {
      const reply = findReply(get().conversation, messageId);
      if (!reply || !canUndo(reply, ctx)) return;
      const { go, remove, putBack, update: change } = ctx.actions;
      if (reply.type === "moved") {
        const back = placeBefore(reply, ctx.place, ctx.dashboards);
        if (back) go(back);
      }
      if (reply.type === "delete" && reply.removed && !putBack(reply.removed)) return;
      if (reply.type === "preview" && reply.savedId) {
        if (reply.status === "updated" && reply.specBefore) change(reply.savedId, reply.specBefore);
        else remove(reply.savedId);
        if (reply.rangeBefore && ctx.place.range === reply.range) go({ ...ctx.place, range: reply.rangeBefore });
      }
      update(markUndone(get().conversation, messageId));
    },

    stop: () => {
      if (!get().busy) return;
      cancel();
      update(addReply(get().conversation, { type: "text", text: "Stopped. Nothing was changed." }));
    },

    settle: (messageId, outcome) => update(settlePreview(get().conversation, messageId, outcome)),
    restore: (messageId) => update(restorePreview(get().conversation, messageId)),
    clearSubject: () => update({ ...get().conversation, subject: null }),

    newConversation: () => {
      cancel();
      set({ draft: "" });
      update(emptyConversation(), setAside());
    },

    openConversation: (id) => {
      const next = get().others.find((c) => c.id === id);
      if (!next) return;
      cancel();
      update(next, setAside().filter((c) => c !== next));
    },

    renameConversation: (id, title) => {
      const { conversation, others } = get();
      if (id === conversation.id) return update({ ...conversation, title });
      update(conversation, others.map((c) => (c.id === id ? { ...c, title } : c)));
    },

    deleteConversation: (id) => {
      const { conversation, others } = get();
      if (id !== conversation.id) return update(conversation, others.filter((c) => c.id !== id));
      // A reply still on its way would bring the deleted conversation back.
      cancel();
      update(emptyConversation());
    },
  };
});
