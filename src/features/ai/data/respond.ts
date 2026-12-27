/**
 * One message in, one reply out.
 *
 * Three steps. What the words settle beyond doubt ("last 24 hours", "by region",
 * "undo") is answered at once, the same with a model or without. Anything else
 * goes to the model, if there is one, which only names what is wanted. Without
 * one, or when it fails, built-in matching reads it instead. Whoever read it,
 * the functions here do the work, so all three end in the same replies.
 */

import { serverNow } from "../../../shared/time";
import { makePanel, type PanelSpec } from "../../dashboards/domain/panelSpec";
import { getStream } from "../../../shared/catalog/streams";
import { offlinePanel, panelForAnswer } from "../domain/answer";
import { describeMove, movePlace, readControl, readDelete, type Place } from "../domain/control";
import type { AnswerReply, DashboardState, Reply, ResolvedSubject } from "../domain/conversation";
import { leavesOut, namesNoReading, placeAsked, readQuestion, withoutAsking, type Ask, type Question } from "../domain/question";
import { applyChange, describeChanges, rangeLabel, readChange, type PanelChange } from "../domain/refine";
import { detectRange, readIntent, readUnapplied } from "../domain/request";
import { questionsFor, suggestionsFor } from "../domain/suggestions";
import { carryOut } from "./carryOut";
import type { ModelReply } from "./model";
import { answerClarification, beforeProviders, confidentReading, entriesForProject, parsePrompt, type ClarifyOption, type ParseResult } from "./providers";

export interface RespondContext extends DashboardState {
  subject: ResolvedSubject | null;
}

const text = (words: string, ideas?: readonly string[]): Reply => ({ type: "text", text: words, ...(ideas ? { ideas: [...ideas] } : {}) });
export const notUnderstood = (prompt: string, fleetId: string) => text(`I couldn't match “${prompt}” to a reading or an action. Try one of these.`, suggestionsFor(fleetId));

const CONFIRM = /^(yes|yep|ok(ay)?|add( (it|this|that))?|save( (it|this|that))?|looks good)( to (the|my) dashboard)?[\s.!]*$/i;
const HIDE = /^(please\s+)?(now\s+)?hide\b/i;
const UNDO = /^(please\s+)?(undo|go back$)/i;
const REDO = /^(please\s+)?redo\b/i;
const CARRY_ON = /\b(instead|same)\b/i;
const AS_PANEL = /^(please\s+)?((show|make|turn|draw|plot|see)( me)? )?((it|that|this) )?((as|into|in) )?(a |the )?(panel|chart|graph)[\s.!]*$/i;
const NAMED = /\b(?:the|my)\s+(.+?)\s+(?:panel|chart|graph)\b/i;
const CHART_WORDS = /^(?:line|bar|gauge|donut|pie|table|map|histogram|heat ?map|current|last|new|whole)$/i;

const CAN_CHANGE = "I can change a panel's reading, chart type, average or maximum, grouping, cohort, time range and title.";

/** "Undo", "undo that". What it undoes is the store's to work out. */
export const isUndo = (prompt: string): boolean => UNDO.test(prompt.trim());

export const help = (fleetId: string) =>
  text(`Ask about your data, for example “${questionsFor(fleetId)[0]}”. Or describe a panel, for example “${suggestionsFor(fleetId)[0]}”, and I'll show you a preview. Then refine it: “by region”, “as a table”, “last 24 hours”. I can also open a dashboard, project, device or view, and delete a panel.`);

export async function respond(prompt: string, ctx: RespondContext, signal?: AbortSignal, model?: (signal?: AbortSignal) => Promise<ModelReply>): Promise<Reply> {
  const sure = readForSure(prompt, ctx);
  if (sure.reply) return sure.reply;
  const answer = (await model?.(signal)) ?? { kind: "off" };
  if (answer.kind === "intent") {
    const reply = carryOut(answer.intent, prompt, ctx);
    if (reply) return reply;
  }
  const reply = await sure.otherwise();
  // An intent the app could not use is a failed reply as well.
  return answer.kind !== "off" && "source" in reply ? { ...reply, source: "fallback" } : reply;
}

type Reading = { reply: Reply; otherwise?: never } | { reply: null; /** Built-in matching's best attempt. */ otherwise: () => Promise<Reply> };

function readForSure(prompt: string, ctx: RespondContext): Reading {
  const reply = settled(prompt, ctx);
  return typeof reply === "function" ? { reply: null, otherwise: reply } : { reply };
}

/** The reply, when the words leave no doubt; otherwise how to make one without
 *  a model. */
function settled(prompt: string, ctx: RespondContext): Reply | (() => Promise<Reply>) {
  const { fleetId, range } = ctx.place;
  const intent = readIntent(prompt);
  if (ctx.subject?.answer && (CONFIRM.test(prompt.trim()) || AS_PANEL.test(prompt.trim()))) return showAsPanel(ctx.subject.answer, ctx.place);
  if (ctx.subject && CONFIRM.test(prompt.trim())) return text("Use the button on the preview to save it. Nothing changes on the dashboard until you do.");
  if (intent === "chat") return help(fleetId);
  if (isUndo(prompt)) return text("There is nothing to undo. To go back to an earlier preview, choose Restore on it.");
  if (REDO.test(prompt)) return text("I can't redo. Ask for the change again.");
  if (HIDE.test(prompt)) return text("I can't hide panels. Use “Remove from this view” on the panel, or ask me to delete it.");

  const question = readQuestion(prompt);
  if (question) return answerTo(prompt, question, ctx);

  // A panel has no time range of its own, so for a saved one "last 24 hours"
  // can only mean the dashboard. A preview does have one until it is saved.
  const aboutPreview = ctx.subject !== null && !ctx.panels.includes(ctx.subject.spec);
  const control = readControl(prompt, { ...ctx, rangeIsForDashboard: !aboutPreview });
  if (control?.kind === "say") return text(control.text);
  if (control?.kind === "choose") return { type: "where", question: control.question, options: control.options, answered: false };
  if (control) return move(ctx, control.patch, control.notes);

  const removal = readDelete(prompt, ctx.panels);
  if (removal) return askToDelete(removal, prompt, ctx);

  // The panel's own name is taken out before the change is read, or "make the
  // max speed panel a table" would also ask for the maximum.
  const named = intent === "edit" ? namedPanel(prompt, ctx.panels) : null;
  const read = readChange(named ? prompt.replace(NAMED, " ") : prompt, fleetId);
  const asksChange = Object.keys(read.change).length > 0;

  const followsUp = intent === "edit" || CARRY_ON.test(prompt) || (read.rest === "" && (asksChange || read.unknownCohort !== undefined));
  if (!followsUp) {
    const early = beforeProviders(prompt, { fleetId, range });
    return early ? fromParse(early, prompt, fleetId) : async () => fromParse(await parsePrompt(prompt, { fleetId, range }), prompt, fleetId);
  }

  // "Last 24 hours" after an answer is the same question about another window.
  const { answer } = ctx.subject ?? {};
  if (answer && !named && Object.keys(read.change).join() === "range" && read.rest === "" && read.change.range) {
    return { ...answer, place: { ...answer.place, range: read.change.range }, asOf: serverNow() };
  }

  if (named && named.matches.length === 0) return text(`There is no panel called “${named.name}” on this dashboard.`);
  if (named && named.matches.length > 1) return which("More than one panel has that name. Which one?", named.matches, prompt);
  const match = named?.matches[0];
  const subject: ResolvedSubject | null = match ? { spec: match, targetId: match.id, range: null } : ctx.subject;

  if (!subject) {
    if (ctx.panels.length === 0) return text("There is no panel to change yet. Describe one first.");
    return which("Which panel do you mean?", ctx.panels, prompt);
  }
  const refined = refineSubject(prompt, read, subject, ctx);
  // Words left over that no reading matches: something else was wanted.
  return read.rest && !confidentReading(read.rest, fleetId, entriesForProject(fleetId)) ? async () => refined : refined;
}

/* ------------------------------------------------------------- questions */

function answerTo(prompt: string, { ask, groupBy }: Question, ctx: RespondContext): Reply | (() => Promise<Reply>) {
  const named = ask === "summary" ? namedPanel(prompt, ctx.panels) : null;
  if (named && named.matches.length === 0) return text(`There is no panel called “${named.name}” on this dashboard.`);
  if (named && named.matches.length > 1) return which("More than one panel has that name. Which one?", named.matches, prompt);
  if (named?.matches[0]) return investigate(named.matches[0], ctx.place);

  const place = placeAsked(prompt, ctx.place);
  if (ask === "health" || ask === "silent") return answerReply(ask, ask === "silent" ? offlinePanel(place.fleetId) : null, prompt, ctx.place);

  const { subject } = ctx;
  // "Are any overheating?" about a temperature means that temperature.
  const sameHeat = subject !== null && /temp/i.test(subject.spec.query.field) && /^temperature$/.test(withoutAsking(prompt).replace(/\b(overheat\w*|(running |too )?hot)\b/gi, "temperature").replace(/\b(are|is|devices?|trucks?|scooters?|the)\b/gi, "").trim());
  if (sameHeat || namesNoReading(prompt, place.fleetId)) {
    if (subject) {
      const saved = ctx.panels.find((p) => p.id === subject.targetId);
      if (ask === "summary" && saved) return investigate(saved, ctx.place);
      const spec = ask === "summary" ? subject.spec : panelForAnswer(ask, subject.spec, groupBy ?? null);
      return answerReply(ask, spec, prompt, { ...ctx.place, range: subject.range ?? ctx.place.range }, saved?.id ?? null);
    }
    if (ask === "summary" && ctx.panels.length > 0) return which("Which panel do you mean?", ctx.panels, prompt);
    return text("Which reading do you mean? Name it, or try one of these.", questionsFor(place.fleetId));
  }

  return () => answerReading(ask, groupBy, prompt, ctx.place);
}

async function answerReading(ask: Ask, groupBy: Question["groupBy"], prompt: string, from: Place): Promise<Reply> {
  const place = placeAsked(prompt, from);
  const result = await parsePrompt(withoutAsking(prompt), { fleetId: place.fleetId, range: place.range });
  if (result.kind === "refuse") return notUnderstood(prompt, place.fleetId);
  if (result.kind === "clarify") {
    return { type: "question", question: "Which reading do you mean?", options: result.options, draft: { ...result.draft, groupBy: groupBy ?? result.draft?.groupBy }, prompt, source: result.source, answered: false, ask };
  }
  return fromReading(ask, result, prompt, from, groupBy);
}

export function fromReading(ask: Ask, result: Extract<ParseResult, { kind: "panel" }>, prompt: string, place: Place, groupBy?: Question["groupBy"]): Reply {
  const reply = answerReply(ask, panelForAnswer(ask, result.spec, groupBy ?? null), prompt, place);
  // What was corrected still holds. What a panel can't do does not: an answer can.
  return { ...reply, source: result.source, notes: [...result.repairs.filter((r) => r.what !== "unapplied" && r.what !== "unavailable").map((r) => r.note), ...reply.notes] };
}

export function answerReply(ask: Ask, spec: PanelSpec | null, prompt: string, from: Place, panelId: string | null = null): AnswerReply {
  const { fleetId, region, deviceId, range } = placeAsked(prompt, from);
  const looksElsewhere = region !== from.region || deviceId !== from.deviceId;
  const notes = readUnapplied(prompt, fleetId)
    .filter((u) => u.about === "kind" || u.about === "time" || (u.about === "place" && !looksElsewhere && region === null))
    .map((u) => `Not applied: “${u.part}”. ${u.about === "place" ? "This fleet has no single region by that name." : u.reason}`);
  const without = leavesOut(prompt);
  if (without && notes.length === 0) notes.push(`Not applied: “${without}”. An answer covers every device in its scope.`);
  return { type: "answer", ask, spec, panelId, place: { fleetId, region, deviceId, range: detectRange(prompt.toLowerCase()) ?? range }, asOf: serverNow(), notes, source: "local" };
}

/** What a saved panel shows now, in words. */
export function investigate(panel: PanelSpec, { fleetId, region, deviceId, range }: Place): AnswerReply {
  return { type: "answer", ask: "summary", spec: panel, panelId: panel.id, place: { fleetId, region, deviceId, range }, asOf: serverNow(), notes: [], source: "local" };
}

const freshId = ({ title, viz, query }: PanelSpec) => makePanel({ title, viz, stream: query.stream, field: query.field }).id;

/** The panel behind an answer, as a preview like any other. */
export function showAsPanel({ spec, place: asked, source }: AnswerReply, place: Place): Reply {
  if (!spec) return text("That answer has no panel of its own. Describe the panel you want.");
  const elsewhere = asked.fleetId !== place.fleetId || asked.region !== place.region || asked.deviceId !== place.deviceId;
  const notes = elsewhere ? ["A panel follows the fleet, region and device picked at the top, so this can differ from the answer."] : [];
  return preview({ spec: { ...spec, id: freshId(spec) }, range: asked.range === place.range ? null : asked.range, targetId: null, changes: [], notes, source });
}

/** The reply for a move. The store carries it out, once the reply is final. */
export function move(ctx: Pick<DashboardState, "place" | "dashboards">, patch: Partial<Place>, notes: string[] = []): Reply {
  const after = movePlace(ctx.place, patch, ctx.dashboards);
  const changes = describeMove(ctx.place, after, ctx.dashboards);
  if (changes.length === 0) return text(["The dashboard is already showing that.", ...notes].join(" "));
  return { type: "moved", changes, notes, before: ctx.place, after, undone: false };
}

export function askToDelete(removal: NonNullable<ReturnType<typeof readDelete>>, prompt: string, ctx: RespondContext): Reply {
  if (removal.kind === "say") return text(removal.text);
  if (removal.kind === "named") {
    const [first] = removal.matches;
    if (!first) return text(`There is no panel called “${removal.name}” on this dashboard.`);
    return removal.matches.length > 1 ? which("More than one panel has that name. Which one?", removal.matches, prompt) : confirmDelete(first, ctx);
  }
  const saved = ctx.panels.find((p) => p.id === ctx.subject?.targetId);
  if (saved) return confirmDelete(saved, ctx);
  if (ctx.subject) return text("That preview is not on the dashboard. Choose Discard to set it aside.");
  return ctx.panels.length > 0 ? which("Which panel do you want to delete?", ctx.panels, prompt) : text("There is no panel to delete.");
}

export function confirmDelete(panel: PanelSpec, { place, dashboards }: Pick<DashboardState, "place" | "dashboards">): Reply {
  const name = dashboards.find((d) => d.id === place.dashboardId)?.name ?? "this dashboard";
  return { type: "delete", panel: { id: panel.id, title: panel.title }, dashboard: { id: place.dashboardId, name }, status: "open", removed: null };
}

export function refineSubject(prompt: string, read: ReturnType<typeof readChange>, subject: ResolvedSubject, ctx: RespondContext): Reply {
  const { fleetId, range: dashboardRange } = ctx.place;
  const change: PanelChange = { ...read.change };
  const notes = readUnapplied(prompt, fleetId).map((u) => `Not applied: “${u.part}”. ${u.reason}`);
  if (read.unknownCohort) notes.push(`Not applied: “cohort ${read.unknownCohort}”. Rollout cohorts are A to D.`);

  if (read.rest) {
    const reading = confidentReading(read.rest, fleetId, entriesForProject(fleetId));
    if (reading && reading.kind !== "text") change.reading = { stream: reading.stream, field: reading.field };
    else notes.push(`Not applied: “${read.rest}”. ${reading ? "It is text, so it can't be charted." : CAN_CHANGE}`);
  }

  const spec = applyChange(subject.spec, change, prompt, subject.targetId !== null);
  const wantsRange = change.range ?? subject.range;
  const range = wantsRange && wantsRange !== dashboardRange ? wantsRange : null;

  // The Worker always totals a platform-computed count, whatever is asked.
  if (change.aggregation && change.aggregation !== "sum" && getStream(spec.query.stream)?.derived) {
    notes.push("Not applied: the average or maximum. This reading is a count of devices, so it is always a total.");
  }

  // Against the saved panel when there is one, so Update lists everything it
  // will change and not only the latest step.
  const saved = ctx.panels.find((p) => p.id === subject.targetId);
  const step = describeChanges(subject.spec, spec);
  if (step.length === 0 && (change.range ?? subject.range ?? dashboardRange) === (subject.range ?? dashboardRange)) {
    return text(notes.length > 0 ? notes.join(" ") : Object.keys(change).length > 0 ? "The panel is already like that." : CAN_CHANGE);
  }
  const changes = saved ? describeChanges(saved, spec) : step;
  if (range && range !== subject.range) changes.push(`Time range: ${rangeLabel(range)}`);
  return preview({ spec, range, targetId: subject.targetId, changes, notes, source: "local" });
}

function preview(p: Pick<Extract<Reply, { type: "preview" }>, "spec" | "range" | "targetId" | "changes" | "notes" | "source">): Reply {
  return { type: "preview", ...p, status: "open", savedId: null, rangeBefore: null };
}

export function which(question: string, panels: readonly PanelSpec[], prompt: string): Reply {
  return { type: "which", question, panels: panels.slice(0, 6).map((p) => ({ id: p.id, title: p.title })), prompt, answered: false };
}

function namedPanel(prompt: string, panels: readonly PanelSpec[]): { name: string; matches: PanelSpec[] } | null {
  const name = NAMED.exec(prompt)?.[1]?.trim();
  if (!name || CHART_WORDS.test(name)) return null;
  const wanted = name.toLowerCase();
  const exact = panels.filter((p) => p.title.toLowerCase() === wanted);
  return { name, matches: exact.length > 0 ? exact : panels.filter((p) => p.title.toLowerCase().includes(wanted)) };
}

export function fromParse(result: ParseResult, prompt: string, fleetId: string): Reply {
  if (result.kind === "refuse") return /^I couldn't match|^No available reading/.test(result.reason) ? notUnderstood(prompt, fleetId) : text(result.reason);
  if (result.kind === "clarify") {
    return { type: "question", question: result.question, options: result.options, draft: result.draft ?? {}, prompt, source: result.source, answered: false };
  }
  return preview({ spec: result.spec, range: result.range ?? null, targetId: null, changes: [], notes: result.repairs.map((r) => r.note), source: result.source });
}

/** The reply to a choice made on a question, by button or by typing it. */
export function answerQuestion(asked: Extract<Reply, { type: "question" }>, option: ClarifyOption, place: Place): Reply {
  const { question, options, draft, prompt, source, ask } = asked;
  const result = answerClarification({ kind: "clarify", question, options, draft, source }, option, prompt, ask ? placeAsked(prompt, place) : place);
  return ask && result.kind === "panel" ? fromReading(ask, result, prompt, place) : fromParse(result, prompt, place.fleetId);
}
