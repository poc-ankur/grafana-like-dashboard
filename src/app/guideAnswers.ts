/** What the guide says about a topic, a question or a thing pointed at. */

import { lessonById } from "../features/guide/domain/lessons";
import { closest, matchGuide } from "../features/guide/domain/match";
import { HELP_TOPICS, type HelpTopic } from "../features/help/domain/topics";
import { useDashboard } from "../features/dashboards/data/dashboardsStore";
import type { GuideAnswer } from "../shared/help/appHelp";
import { LESSON_IDS, type LessonId } from "../shared/help/guideIds";
import type { HelpTarget } from "../shared/help/targets";

export const topic = (id: string): HelpTopic | undefined => HELP_TOPICS.find((t) => t.id === id);

/** The lesson that teaches what a topic is about. */
const LESSON_FOR: Record<string, LessonId> = {
  "start-ask": "ask", "start-check": "wrong", "start-expand": "wrong", silent: "wrong", limits: "wrong",
  range: "closer", device: "closer", views: "views", "ask-refine": "ask", "ask-investigate": "investigate",
  "panel-add": "ask", "panel-move": "yours", "panel-resize": "yours", "panel-remove": "yours",
};

/** The silent count as a panel itself states it, never worked out here. */
const silentNow = (root: ParentNode): string =>
  root.querySelector('[data-help="silent"]')?.getAttribute("aria-label")?.replace(/\. Why\?$/, "") ?? "";

export function answerFor(id: string): GuideAnswer | null {
  const lessonId = id.startsWith("lesson-") ? id.slice(7) : null;
  if (lessonId) {
    const known = (LESSON_IDS as readonly string[]).includes(lessonId);
    return known
      ? { topicId: null, lessonId, title: lessonById(lessonId)?.title ?? "Walkthrough", text: "I can walk you through this on a practice copy. Your dashboard is not changed.", more: [], canShow: false }
      : null;
  }
  const found = topic(id);
  if (!found) return null;
  const count = id === "silent" || id === "start-check" ? silentNow(document) : "";
  const text = [found.body, ...(found.ways ?? []).map((w) => `${w.by}: ${w.how}`), count && `On this page now: ${count}.`].filter(Boolean).join(" ");
  return { topicId: id, lessonId: LESSON_FOR[id] ?? null, title: found.title, text, more: [], canShow: found.target !== undefined };
}

export function answer(prompt: string): GuideAnswer | null {
  const id = matchGuide(prompt);
  if (id === null) return null;
  if (id) return answerFor(id);
  const more = closest(prompt).flatMap((near) => {
    const title = answerFor(near)?.title;
    return title ? [{ id: near, title }] : [];
  });
  return { topicId: null, lessonId: null, title: "I don't have that one", text: "Nothing in my notes covers it. These are the nearest:", more, canShow: false };
}

export interface Picked {
  title: string;
  text: string;
  panelId: string | null;
}

/** What the thing under the pointer or the keyboard is, or null. */
export function describe(from: Element): Picked | null {
  const control = from.closest<HTMLElement>("[data-help]");
  const panel = from.closest<HTMLElement>("[data-panel-id]");
  const panelId = panel?.dataset.panelId ?? null;
  const name = control?.dataset.help as HelpTarget | undefined;
  // The header doubles as the handle for moving: picking it means the panel.
  const about = name && !(panel && (name === "move-panel" || name === "resize-panel")) ? HELP_TOPICS.find((t) => t.target === name) : undefined;
  if (about) return { title: about.title, text: about.body, panelId };
  if (!panel) return null;
  const spec = useDashboard.getState().dashboard.panels.find((p) => p.id === panelId);
  const chart = spec && topic(`chart-${spec.viz}`);
  if (!spec || !chart) return null;
  const count = silentNow(panel);
  return { title: `${spec.title} (${chart.title})`, text: [chart.body, count && `Right now: ${count}.`].filter(Boolean).join(" "), panelId };
}

