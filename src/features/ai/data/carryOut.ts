/**
 * Does what a model asked for, with the same functions the built-in reading
 * uses. Everything it names is looked up here: a reading in the catalog, a panel
 * on this dashboard, a project or region that exists. Null when a name leads
 * nowhere, and built-in matching has a go instead.
 *
 * Nothing here saves or deletes. A saved panel changes only on a click.
 */

import { fieldExists, type PanelSpec } from "../../dashboards/domain/panelSpec";
import { devicesIn, FLEETS } from "../../../shared/catalog/fleet";
import { offlinePanel, panelForAnswer } from "../domain/answer";
import type { Place } from "../domain/control";
import type { Reply, ResolvedSubject } from "../domain/conversation";
import type { Intent } from "../domain/intent";
import { appHelp } from "../../../shared/help/appHelp";
import type { PanelChange } from "../domain/refine";
import { detectRange } from "../domain/request";
import { draftToResult, entriesForProject, toOption, withUnapplied } from "./providers";
import { answerReply, askToDelete, fromParse, fromReading, help, investigate, move, notUnderstood, refineSubject, which, type RespondContext } from "./respond";

const plain = (text: string) => text.toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();

/** Those called exactly that, or else those whose name contains it. */
function called<T>(name: string, all: readonly T[], nameOf: (item: T) => string): T[] {
  const wanted = plain(name);
  if (!wanted) return [];
  const exact = all.filter((item) => plain(nameOf(item)) === wanted);
  return exact.length > 0 ? exact : all.filter((item) => plain(nameOf(item)).includes(wanted));
}

/** A model's title, unless it states a number the user did not: a figure in a
 *  heading reads as the app's own. */
function honestTitle(title: string | undefined, prompt: string): string | undefined {
  return title?.match(/\d+/g)?.some((n) => !prompt.includes(n)) ? undefined : title;
}

export function carryOut(intent: Intent, prompt: string, ctx: RespondContext): Reply | null {
  const { place, panels, dashboards } = ctx;
  const { fleetId, range } = place;
  const panelsCalled = (name: string) => called(name, panels, (p) => p.title);

  switch (intent.intent) {
    case "create": {
      const { intent: _, ...said } = intent;
      const draft = { ...said, title: honestTitle(said.title, prompt) };
      if (!draft.stream || !draft.field) return null;
      const result = draftToResult(draft, prompt, "model", entriesForProject(fleetId));
      return result.kind === "refuse" ? null : fromParse(withUnapplied(result, prompt, { fleetId, range }), prompt, fleetId);
    }

    case "clarify": {
      const entries = entriesForProject(fleetId);
      const options = entries.filter((e) => intent.options.some((o) => o.stream === e.stream && o.field === e.field)).map(toOption);
      const result = draftToResult({ clarify: { question: "Which reading do you mean?", options: options.slice(0, 6) } }, prompt, "model", entries);
      if (result.kind !== "clarify") return null;
      const reply = fromParse(result, prompt, fleetId);
      return reply.type === "question" && intent.ask ? { ...reply, ask: intent.ask } : reply;
    }

    case "refine": {
      const named = intent.panel ? panelsCalled(intent.panel) : [];
      if (named.length > 1) return which("More than one panel has that name. Which one?", named, prompt);
      const [saved] = named;
      const subject: ResolvedSubject | null = saved ? (saved.id === ctx.subject?.targetId ? ctx.subject : { spec: saved, targetId: saved.id, range: null }) : ctx.subject;
      if (!subject) return panels.length > 0 ? which("Which panel do you mean?", panels, prompt) : null;

      const { stream, field } = intent;
      const change: PanelChange = {};
      if (intent.viz) change.viz = intent.viz;
      // A count or the last value is how a tile starts, not something to change to.
      if (intent.aggregation && intent.aggregation !== "count" && intent.aggregation !== "last") change.aggregation = intent.aggregation;
      if (intent.groupBy !== undefined) change.groupBy = intent.groupBy;
      if (intent.cohort !== undefined) change.cohort = intent.cohort;
      if (intent.range) change.range = intent.range;
      const title = honestTitle(intent.title, prompt);
      if (title) change.title = title;
      if (stream && field && !(stream === subject.spec.query.stream && field === subject.spec.query.field)) {
        const entry = entriesForProject(fleetId).find((e) => e.stream === stream && e.field === field);
        if (!entry || entry.kind === "text") return null;
        change.reading = { stream, field };
      }
      if (Object.keys(change).length === 0) return null;
      const reply = refineSubject(prompt, { change, rest: "" }, subject, ctx);
      return reply.type === "preview" ? { ...reply, source: "model" } : reply;
    }

    case "ask": {
      const at: Place = { ...place, range: intent.range ?? ctx.subject?.range ?? range };
      if (intent.ask === "health" || intent.ask === "silent") {
        return { ...answerReply(intent.ask, intent.ask === "silent" ? offlinePanel(fleetId) : null, prompt, at), source: "model" };
      }
      const groupBy = intent.groupBy && intent.groupBy !== "fleet" && intent.groupBy !== "device" ? intent.groupBy : undefined;
      if (intent.stream && intent.field && fieldExists(intent.stream, intent.field)) {
        const result = draftToResult({ stream: intent.stream, field: intent.field, cohort: intent.cohort }, prompt, "model", entriesForProject(fleetId));
        if (result.kind !== "panel") return null;
        return withRange(fromReading(intent.ask, result, prompt, at, groupBy), prompt, intent.range);
      }
      if (intent.stream || intent.field || !ctx.subject) return null;
      const { spec, targetId } = ctx.subject;
      return { ...answerReply(intent.ask, panelForAnswer(intent.ask, spec, groupBy ?? null), prompt, at, targetId), source: "model" };
    }

    case "investigate": {
      const found: readonly PanelSpec[] = intent.panel ? panelsCalled(intent.panel) : panels.filter((p) => p.id === ctx.subject?.targetId);
      if (found.length > 1) return which("More than one panel has that name. Which one?", found, prompt);
      const [panel] = found;
      return panel ? { ...investigate(panel, place), source: "model" } : null;
    }

    case "scope": {
      const patch: Partial<Place> = {};
      if (intent.range) patch.range = intent.range;
      if (intent.project) {
        const [fleet, second] = called(intent.project, FLEETS, (f) => f.name);
        if (!fleet || second) return null;
        patch.fleetId = fleet.id;
      }
      if (intent.region) {
        const [region, second] = called(intent.region, [...new Set(devicesIn(patch.fleetId ?? fleetId).map((d) => d.region))], (r) => r);
        if (!region || second) return null;
        patch.region = region;
      } else if (intent.allRegions) patch.region = null;
      if (intent.allDevices) patch.deviceId = null;
      return Object.keys(patch).length > 0 ? move(ctx, patch) : null;
    }

    case "open_dashboard": {
      const [dashboard, second] = intent.name ? called(intent.name, dashboards, (d) => d.name) : [];
      return dashboard && !second ? move(ctx, { dashboardId: dashboard.id }) : null;
    }

    case "switch_view":
      return move(ctx, { view: intent.view });

    case "delete":
      return askToDelete(intent.panel ? { kind: "named", name: intent.panel, matches: panelsCalled(intent.panel) } : { kind: "this" }, prompt, ctx);

    case "help":
      return help(fleetId);

    case "guide": {
      const answer = appHelp()?.byId(intent.id);
      return answer ? { type: "guide", ...answer } : null;
    }

    case "none":
      return notUnderstood(prompt, fleetId);
  }
}

/** The words win when they state a range themselves. */
function withRange(reply: Reply, prompt: string, range: Place["range"] | undefined): Reply {
  if (reply.type !== "answer" || !range || detectRange(prompt.toLowerCase())) return reply;
  return { ...reply, place: { ...reply.place, range } };
}
