/**
 * What the app tells a model: recent words, one panel's setup, panel titles,
 * and the project and range. No reading and no device id is in it. An answer's
 * figures are not in the conversation to begin with, and the schema strips
 * device ids from every string (see intent.ts).
 */

import { getField } from "../../../shared/catalog/streams";
import { getFleet } from "../../../shared/catalog/fleet";
import type { PanelSpec } from "../../dashboards/domain/panelSpec";
import type { Place } from "./control";
import type { Conversation, Reply, ResolvedSubject } from "./conversation";
import { MAX_HISTORY, MAX_MESSAGE_CHARS, MAX_PANELS, modelRequestSchema, type ModelRequest } from "./intent";

/** Older messages only set the scene, so less of them is sent. */
const MAX_OLDER_CHARS = 200;

/** A reply as a model needs it: what was done, not what the data said. */
function replyInWords(reply: Reply): string {
  switch (reply.type) {
    case "text":
      return reply.text;
    case "preview":
      return `Previewed the panel “${reply.spec.title}” (${reply.status}).`;
    case "answer":
      return `Answered a question (${reply.ask}) about ${reply.spec ? (getField(reply.spec.query.stream, reply.spec.query.field)?.label ?? reply.spec.title) : "which devices are reporting"}.`;
    case "question":
      return `${reply.question} Options: ${reply.options.map((o) => o.label).join(", ")}`;
    case "which":
      return `${reply.question} Options: ${reply.panels.map((p) => p.title).join(", ")}`;
    case "where":
      return reply.question;
    case "moved":
      return "Changed what the dashboard shows.";
    case "guide":
      return `Explained how to use the app: ${reply.title}.`;
    case "delete":
      return `Asked to confirm deleting “${reply.panel.title}” (${reply.status}).`;
  }
}

/** The conversation must end with the message being asked about. */
export function buildModelRequest(conversation: Conversation, { place, panels, subject }: { place: Place; panels: readonly PanelSpec[]; subject: ResolvedSubject | null }): ModelRequest | null {
  const recent = conversation.messages.slice(-MAX_HISTORY);
  const fleet = getFleet(place.fleetId);
  const built = modelRequestSchema.safeParse({
    messages: recent.map((m, i) => ({
      role: m.role,
      text: (m.role === "user" ? m.text : replyInWords(m.reply)).slice(0, i === recent.length - 1 ? MAX_MESSAGE_CHARS : MAX_OLDER_CHARS),
    })),
    panel: subject && {
      title: subject.spec.title,
      onDashboard: subject.targetId !== null,
      viz: subject.spec.viz,
      stream: subject.spec.query.stream,
      field: subject.spec.query.field,
      aggregation: subject.spec.query.aggregation,
      groupBy: subject.spec.query.groupBy,
      cohort: subject.spec.query.cohort,
    },
    panels: panels.slice(0, MAX_PANELS).map((p) => p.title),
    scope: { project: fleet?.name ?? "", kind: fleet?.kind, range: place.range, deviceSelected: place.deviceId !== null },
  });
  return built.success ? built.data : null;
}
