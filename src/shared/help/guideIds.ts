/**
 * The names the guide can be asked about: a lesson or a Help topic. A fixed list,
 * because the AI model may only pick from it (api/_lib/assistant.ts) and never
 * words an answer itself. A test compares it with Help's own topics.
 */

import { VIZ_IDS } from "../charts/vizIds.js";

export const LESSON_IDS = ["wrong", "closer", "views", "ask", "yours", "investigate", "taster"] as const;
export type LessonId = (typeof LESSON_IDS)[number];

export const TOPIC_IDS = [
  "start-ask", "start-check", "start-expand",
  "project", "device", "region", "range", "live", "dashboard", "views", "commands", "address", "look",
  "limits", "silent", "stale", "unusual", "map", "topology",
  ...VIZ_IDS.map((id) => `chart-${id}` as const),
  "ask-refine", "ask-move", "ask-delete", "ask-investigate", "ask-history",
  "panel-add", "panel-edit", "panel-move", "panel-resize", "panel-remove", "panel-back", "panel-reset",
  "demo-states", "demo-speed",
] as const;

export const GUIDE_IDS: readonly string[] = [...TOPIC_IDS, ...LESSON_IDS.map((id) => `lesson-${id}`)];
