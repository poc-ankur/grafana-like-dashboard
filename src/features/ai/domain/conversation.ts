/**
 * A conversation: its messages, what it is currently about, and the rules for
 * moving it on. Pure, and described by Zod because conversations are stored and
 * a stored one is never trusted to have the right shape.
 *
 * No reading is ever stored here, only panels and words; a preview asks for its
 * data again each time it is shown.
 */

import { z } from "zod";
import { DASH_VIEWS, panelLayoutsSchema, panelSpecSchema, type PanelSpec } from "../../dashboards/domain/panelSpec";
import { RANGES, type RangeKey } from "../../../shared/time";
import { placeBefore, type DashboardInfo, type Place } from "./control";
import { ASKS } from "./question";

const rangeSchema = z.enum(RANGES.map((r) => r.key) as [RangeKey, ...RangeKey[]]);
const sourceSchema = z.enum(["model", "recorded", "local", "fallback"]);

const placeSchema = z.object({
  dashboardId: z.string(),
  view: z.enum(DASH_VIEWS),
  fleetId: z.string(),
  region: z.string().nullable(),
  deviceId: z.string().nullable(),
  range: rangeSchema,
});

/** What putting a deleted panel back needs (dashboards/domain/removal.ts). Kept
 *  with the message so Undo still works after a reload. */
const removedSchema = z.object({ spec: panelSpecSchema, index: z.number().int().min(0), layouts: z.record(z.string(), panelLayoutsSchema) });
export type RemovedPanel = z.infer<typeof removedSchema>;

/** What a request had settled before it needed a question answered. */
const settledSchema = z.object({
  viz: z.string().optional(),
  aggregation: z.string().optional(),
  groupBy: z.string().nullish(),
  cohort: z.string().nullish(),
  range: z.string().optional(),
});

const replySchema = z.discriminatedUnion("type", [
  z.object({
    type: z.literal("text"),
    text: z.string(),
    /** Things that can be asked instead, when this could not be. */
    ideas: z.array(z.string()).nullish(),
  }),
  /** A question and the moment it was asked. The figures are worked out when it
   *  is shown (domain/answer.ts), so none is ever stored. */
  z.object({
    type: z.literal("answer"),
    ask: z.enum(ASKS),
    spec: panelSpecSchema.nullable(),
    /** The saved panel it is about, or null. */
    panelId: z.string().nullable(),
    place: z.object({ fleetId: z.string(), region: z.string().nullable(), deviceId: z.string().nullable(), range: rangeSchema }),
    asOf: z.number(),
    notes: z.array(z.string()),
    source: sourceSchema,
  }),
  z.object({
    type: z.literal("preview"),
    spec: panelSpecSchema,
    /** Asked for in the request. A panel has no range of its own, so saving the
     *  preview moves the whole dashboard to it, and the preview says so. */
    range: rangeSchema.nullable(),
    /** The saved panel this would change, or null for a new one. */
    targetId: z.string().nullable(),
    changes: z.array(z.string()),
    notes: z.array(z.string()),
    source: sourceSchema,
    status: z.enum(["open", "added", "updated", "dismissed", "undone"]),
    savedId: z.string().nullable(),
    /** The dashboard's range before saving moved it, for Undo. */
    rangeBefore: rangeSchema.nullable(),
    /** The saved panel as it was before Update, for Undo. */
    specBefore: panelSpecSchema.nullish(),
  }),
  z.object({
    type: z.literal("question"),
    question: z.string(),
    options: z.array(z.object({ label: z.string(), stream: z.string(), field: z.string() })),
    draft: settledSchema,
    prompt: z.string(),
    source: sourceSchema,
    answered: z.boolean(),
    /** Set when the reading was needed to answer a question, not for a panel. */
    ask: z.enum(ASKS).nullish(),
  }),
  z.object({
    type: z.literal("which"),
    question: z.string(),
    panels: z.array(z.object({ id: z.string(), title: z.string() })),
    prompt: z.string(),
    answered: z.boolean(),
  }),
  /** The dashboard was moved: range, project, device, region, dashboard or view. */
  z.object({
    type: z.literal("moved"),
    changes: z.array(z.string()),
    notes: z.array(z.string()),
    before: placeSchema,
    after: placeSchema,
    undone: z.boolean(),
  }),
  z.object({
    type: z.literal("where"),
    question: z.string(),
    options: z.array(z.object({ label: z.string(), go: placeSchema.partial() })),
    answered: z.boolean(),
  }),
  /** How to use the app: a Help topic or a walkthrough (shared/help/appHelp.ts). */
  z.object({
    type: z.literal("guide"),
    topicId: z.string().nullable(),
    lessonId: z.string().nullable(),
    title: z.string(),
    text: z.string(),
    more: z.array(z.object({ id: z.string(), title: z.string() })),
    canShow: z.boolean(),
  }),
  /** Waits for a click. Nothing is deleted by a message alone. */
  z.object({
    type: z.literal("delete"),
    panel: z.object({ id: z.string(), title: z.string() }),
    dashboard: z.object({ id: z.string(), name: z.string() }),
    status: z.enum(["open", "deleted", "kept", "restored"]),
    removed: removedSchema.nullable(),
  }),
]);
export type Reply = z.infer<typeof replySchema>;
export type PreviewReply = Extract<Reply, { type: "preview" }>;
export type AnswerReply = Extract<Reply, { type: "answer" }>;

const messageSchema = z.discriminatedUnion("role", [
  z.object({ id: z.string(), role: z.literal("user"), at: z.number(), text: z.string() }),
  z.object({ id: z.string(), role: z.literal("assistant"), at: z.number(), reply: replySchema }),
]);
export type Message = z.infer<typeof messageSchema>;

const subjectSchema = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("draft"), messageId: z.string() }),
  z.object({ kind: z.literal("panel"), panelId: z.string() }),
]);
export type Subject = z.infer<typeof subjectSchema>;

const conversationSchema = z.object({
  id: z.string(),
  title: z.string(),
  createdAt: z.number(),
  updatedAt: z.number(),
  messages: z.array(messageSchema),
  /** What "it" means. */
  subject: subjectSchema.nullable(),
  /** The one preview drawn as a live chart. The rest are a line each, because
   *  queries run one at a time and the dashboard needs them too. */
  liveId: z.string().nullable(),
});
export type Conversation = z.infer<typeof conversationSchema>;

export const MAX_CONVERSATIONS = 50;
export const MAX_MESSAGES = 200;

let counter = 0;
const newId = (prefix: string) => `${prefix}${Date.now().toString(36)}${(counter++).toString(36)}`;

export function emptyConversation(now = Date.now()): Conversation {
  return { id: newId("c"), title: "New conversation", createdAt: now, updatedAt: now, messages: [], subject: null, liveId: null };
}

function append(c: Conversation, message: Message): Conversation {
  return { ...c, updatedAt: message.at, messages: [...c.messages, message].slice(-MAX_MESSAGES) };
}

export function addUserMessage(c: Conversation, text: string, now = Date.now()): Conversation {
  const first = !c.messages.some((m) => m.role === "user");
  return append(first ? { ...c, title: text.slice(0, 60) } : c, { id: newId("m"), role: "user", at: now, text });
}

/** A new preview becomes both the live one and the subject. An answer becomes
 *  the subject too, so "why?" goes on from it. */
export function addReply(c: Conversation, reply: Reply, now = Date.now()): Conversation {
  const id = newId("m");
  const next = append(c, { id, role: "assistant", at: now, reply });
  if (reply.type === "preview") return { ...next, liveId: id, subject: { kind: "draft", messageId: id } };
  if (reply.type !== "answer" || !reply.spec) return next;
  return { ...next, subject: reply.panelId ? { kind: "panel", panelId: reply.panelId } : { kind: "draft", messageId: id } };
}

export function findReply(c: Conversation, messageId: string): Reply | null {
  const message = c.messages.find((m) => m.id === messageId);
  return message?.role === "assistant" ? message.reply : null;
}

/** The dashboard as the chat needs to know it to act on it. */
export interface DashboardState {
  place: Place;
  dashboards: readonly DashboardInfo[];
  panels: readonly PanelSpec[];
}

function patchReply(c: Conversation, messageId: string, patch: (reply: Reply) => Reply): Conversation {
  return { ...c, messages: c.messages.map((m) => (m.id === messageId && m.role === "assistant" ? { ...m, reply: patch(m.reply) } : m)) };
}

export function markAnswered(c: Conversation, messageId: string): Conversation {
  return patchReply(c, messageId, (r) => (r.type === "question" || r.type === "which" || r.type === "where" ? { ...r, answered: true } : r));
}

/** The preview was saved or set aside. A saved panel becomes the subject, so
 *  "now by region" goes on from it. */
export function settlePreview(
  c: Conversation,
  messageId: string,
  outcome: { status: "added" | "updated"; savedId: string; rangeBefore: RangeKey | null; specBefore?: PanelSpec | null } | { status: "dismissed" },
): Conversation {
  const reply = findReply(c, messageId);
  if (reply?.type !== "preview") return c;
  const about = outcome.status === "dismissed" ? reply.targetId : outcome.savedId;
  const next = patchReply(c, messageId, (r) => (r.type === "preview" ? { ...r, ...outcome } : r));
  return { ...next, liveId: c.liveId === messageId ? null : c.liveId, subject: about ? { kind: "panel", panelId: about } : null };
}

export function settleDelete(c: Conversation, messageId: string, outcome: { status: "deleted"; removed: RemovedPanel } | { status: "kept" }): Conversation {
  return patchReply(c, messageId, (r) => (r.type === "delete" ? { ...r, ...outcome } : r));
}

export function markUndone(c: Conversation, messageId: string): Conversation {
  const reply = findReply(c, messageId);
  const next = patchReply(c, messageId, (r) => {
    if (r.type === "moved") return { ...r, undone: true };
    if (r.type === "delete") return { ...r, status: "restored", removed: null };
    if (r.type === "preview") return { ...r, status: "undone", savedId: null, rangeBefore: null, specBefore: null };
    return r;
  });
  // The panel is back, and is most likely what comes next.
  return reply?.type === "delete" ? { ...next, subject: { kind: "panel", panelId: reply.panel.id } } : next;
}

/** Compared by what a panel shows; where it sits can change without mattering. */
function sameContent(a: PanelSpec, b: PanelSpec): boolean {
  const content = (spec: PanelSpec) => {
    const { title, viz, query, options } = panelSpecSchema.parse(spec);
    return JSON.stringify([title, viz, query, options]);
  };
  return content(a) === content(b);
}

/** Can this still be undone without undoing something done since? */
export function canUndo(reply: Reply, { place, dashboards, panels }: DashboardState): boolean {
  if (reply.type === "moved") return !reply.undone && placeBefore(reply, place, dashboards) !== null;
  if (reply.type === "delete") return reply.status === "deleted" && reply.removed !== null && reply.dashboard.id === place.dashboardId;
  if (reply.type !== "preview" || (reply.status !== "added" && reply.status !== "updated")) return false;
  const saved = panels.find((p) => p.id === reply.savedId);
  return saved !== undefined && sameContent(saved, reply.spec) && (reply.status === "added" || Boolean(reply.specBefore));
}

/** The latest thing the chat did to the dashboard: what "undo" means. Null when
 *  the latest thing is a preview, which changed nothing. */
export function lastDeed(c: Conversation): { id: string; reply: Reply } | null {
  for (const m of [...c.messages].reverse()) {
    if (m.role !== "assistant") continue;
    const { reply } = m;
    if (reply.type === "preview" && reply.status === "open") return null;
    const done =
      (reply.type === "moved" && !reply.undone) ||
      (reply.type === "delete" && reply.status === "deleted") ||
      (reply.type === "preview" && (reply.status === "added" || reply.status === "updated"));
    if (done) return { id: m.id, reply };
  }
  return null;
}

/** Back to an earlier preview: live again, and what "it" means again. */
export function restorePreview(c: Conversation, messageId: string): Conversation {
  if (findReply(c, messageId)?.type !== "preview") return c;
  const next = patchReply(c, messageId, (r) => (r.type === "preview" ? { ...r, status: "open", savedId: null, rangeBefore: null, specBefore: null } : r));
  return { ...next, liveId: messageId, subject: { kind: "draft", messageId } };
}

export interface ResolvedSubject {
  spec: PanelSpec;
  /** The saved panel behind it, if there is one. */
  targetId: string | null;
  range: RangeKey | null;
  /** Set when it comes from an answer and no panel has been drawn yet. */
  answer?: AnswerReply;
}

/** The panel "it" means now, or null when there is none or it has been deleted. */
export function resolveSubject(c: Conversation, panels: readonly PanelSpec[]): ResolvedSubject | null {
  if (!c.subject) return null;
  if (c.subject.kind === "panel") {
    const { panelId } = c.subject;
    const spec = panels.find((p) => p.id === panelId);
    return spec ? { spec, targetId: spec.id, range: null } : null;
  }
  const reply = findReply(c, c.subject.messageId);
  if (reply?.type === "answer" && reply.spec) return { spec: reply.spec, targetId: null, range: reply.place.range, answer: reply };
  if (reply?.type !== "preview") return null;
  // Its saved panel is gone or on another dashboard: go on as a new panel.
  const targetId = panels.some((p) => p.id === reply.targetId) ? reply.targetId : null;
  return { spec: reply.spec, targetId, range: reply.range };
}

export function deleteWords({ panel, dashboard, status }: Extract<Reply, { type: "delete" }>): string {
  if (status === "open") return `Delete “${panel.title}” from ${dashboard.name}? It goes from all four views.`;
  if (status === "deleted") return `Deleted “${panel.title}” from ${dashboard.name}.`;
  return status === "kept" ? `Kept “${panel.title}”.` : `“${panel.title}” is back where it was.`;
}

/** A reply as a screen reader should hear it: the words, never the chart. */
export function spokenReply(reply: Reply): string {
  switch (reply.type) {
    case "text":
      return reply.text;
    // Its words need the data, so the message itself says them once they exist.
    case "answer":
      return "Fetching readings";
    case "preview":
      return [reply.targetId ? `Preview of the changed panel: ${reply.spec.title}.` : `Preview ready: ${reply.spec.title}.`, ...reply.changes.map((c) => `${c}.`), ...reply.notes].join(" ");
    case "question":
      return `${reply.question} ${reply.options.map((o) => o.label).join(", ")}`;
    case "which":
      return `${reply.question} ${reply.panels.map((p) => p.title).join(", ")}`;
    case "where":
      return `${reply.question} ${reply.options.map((o) => o.label).join(", ")}`;
    case "moved":
      return [reply.undone ? "Undone." : "Done.", ...(reply.undone ? [] : reply.changes.map((c) => `${c}.`)), ...reply.notes].join(" ");
    case "delete":
      return deleteWords(reply);
    case "guide":
      return `${reply.title}. ${reply.text}`;
  }
}

/** Every conversation that can still be read. A message that cannot is dropped
 *  on its own, so one bad preview does not cost the whole conversation. */
export function readConversations(raw: unknown): Conversation[] {
  if (!Array.isArray(raw)) return [];
  return raw.flatMap((item: unknown) => {
    if (typeof item !== "object" || item === null) return [];
    const { messages } = item as { messages?: unknown };
    const kept = Array.isArray(messages) ? messages.filter((m) => messageSchema.safeParse(m).success) : [];
    const parsed = conversationSchema.safeParse({ ...item, messages: kept });
    if (!parsed.success) return [];
    const c = parsed.data;
    const has = (id: string) => c.messages.some((m) => m.id === id);
    return [{ ...c, liveId: c.liveId && has(c.liveId) ? c.liveId : null, subject: c.subject?.kind === "draft" && !has(c.subject.messageId) ? null : c.subject }];
  });
}
