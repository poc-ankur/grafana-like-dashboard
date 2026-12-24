/**
 * The walkthroughs, as data. A step says what to point at, what to say and how to
 * tell it is done. "Done" is read from what the app shows (Screen), never from
 * where the user clicked, so mouse, touch and keyboard count the same.
 */

import type { LessonId } from "../../../shared/help/guideIds";

/** What the guide can see of the app. Gathered by app/GuideHost. */
export interface Screen {
  view: string;
  range: string;
  deviceId: string | null;
  /** Panels on the practice dashboard, and where they are and how big, in this view. */
  panels: number;
  positions: string;
  sizes: string;
  silentNoteOpen: boolean;
  expanded: boolean;
  /** A preview is waiting in the assistant. */
  preview: boolean;
  /** Replies from "Investigate" in the conversation. */
  investigations: number;
}

export type Skill = "silent" | "expand" | "range" | "device" | `view-${string}` | "ask" | "arrange" | "undo" | "investigate";
export type Gesture = "press" | "drag";

export interface Step {
  id: string;
  /** A CSS selector for what to point at. */
  target?: string;
  text: string;
  hint: string;
  gesture?: Gesture;
  /** Absent: the user reads and selects Next. */
  done?: (now: Screen, start: Screen) => boolean;
  /** Once shown, the step is skipped next time. */
  skill?: Skill;
  /** The assistant stays open for this step, also on a narrow screen. */
  chat?: boolean;
}

export interface Lesson {
  id: LessonId;
  title: string;
  steps: readonly Step[];
}

const help = (name: string) => `[data-help="${name}"]`;

const view = (id: string, name: string, question: string): Step => ({
  id: `view-${id}`,
  target: help("views"),
  text: `Select ${name} in the sidebar. It answers “${question}”`,
  hint: "The four view names are in the sidebar, under Dashboards.",
  gesture: "press",
  done: (now) => now.view === id,
  skill: `view-${id}`,
});

export const LESSONS: readonly Lesson[] = [
  {
    id: "wrong",
    title: "Is anything wrong?",
    steps: [
      { id: "silent", target: help("silent"), text: "Some devices have stopped reporting. Before you trust an average, select the count at the foot of a panel to see why.", hint: "Look for “not reporting” or “silent” under a panel.", gesture: "press", done: (now) => now.silentNoteOpen, skill: "silent" },
      { id: "expand", target: help("expand"), text: "Amber means a warning limit was reached, red a critical one. Open a panel with the arrows icon to see its limits.", hint: "It is the two-arrows icon at the top right of a panel.", gesture: "press", done: (now) => now.expanded, skill: "expand" },
      { id: "close", target: '[aria-label="Close expanded view"]', text: "The side column says how to read it, its limits and how fresh it is. Close it when you are done.", hint: "Select Minimize, or press Escape.", gesture: "press", done: (now) => !now.expanded },
    ],
  },
  {
    id: "closer",
    title: "Look closer",
    steps: [
      { id: "range", target: help("range"), text: "Every panel reads the same time range. Choose a different one.", hint: "The buttons from 15m to 7d.", gesture: "press", done: (now, start) => now.range !== start.range, skill: "range" },
      { id: "device", target: help("device"), text: "Now look at one device. Pick any from the Device box.", hint: "Open the box and select a device.", gesture: "press", done: (now) => now.deviceId !== null, skill: "device" },
      { id: "back", target: '[data-guide="back"]', text: "The whole dashboard now shows that device. Select “Back to fleet”.", hint: "It is at the top, beside the device's name.", gesture: "press", done: (now) => now.deviceId === null },
    ],
  },
  {
    id: "views",
    title: "Four views",
    steps: [view("orbit", "Orbit", "Is the fleet healthy?"), view("ledger", "Ledger", "What is near a limit?"), view("topology", "Topology", "Which group is it?"), view("board", "Board", "Just the panels.")],
  },
  {
    id: "ask",
    title: "Ask for a panel",
    steps: [
      { id: "type", target: help("ask"), text: "Describe a panel in your own words, for example “pack temperature by region”, and send it.", hint: "Type in the box and press Enter.", chat: true, done: (now) => now.preview, skill: "ask" },
      { id: "add", target: '[data-guide="add-preview"]', gesture: "press", text: "This is a preview. Ask for a change if you like, then select “Add to dashboard”.", hint: "“Add to dashboard” is under the preview.", chat: true, done: (now, start) => now.panels > start.panels },
    ],
  },
  {
    id: "yours",
    title: "Make it yours",
    steps: [
      { id: "move", target: help("move-panel"), text: "Move a panel: drag it by its header. With a keyboard, focus it, press Space, then use the arrows.", hint: "Drag from the title, not the chart.", gesture: "drag", done: (now, start) => now.positions !== start.positions, skill: "arrange" },
      { id: "resize", target: help("resize-panel"), text: "Resize it: drag the bottom right corner.", hint: "With a keyboard: Space, then Shift and the arrows.", gesture: "drag", done: (now, start) => now.sizes !== start.sizes },
      { id: "delete", target: help("panel-menu"), text: "Open the three dots on a panel and select Delete. This is a practice copy.", hint: "Delete is the last item in the menu.", gesture: "press", done: (now, start) => now.panels < start.panels },
      { id: "undo", target: '[data-guide="undo"]', text: "Changed your mind? Select Undo.", hint: "It is at the foot of the page.", gesture: "press", done: (now, start) => now.panels > start.panels, skill: "undo" },
    ],
  },
  {
    id: "investigate",
    title: "Investigate",
    steps: [
      { id: "investigate", target: help("investigate"), text: "Ask why a panel looks as it does: select Investigate under it.", hint: "With a mouse, point at a panel to make the button appear.", gesture: "press", done: (now, start) => now.investigations > start.investigations, skill: "investigate" },
      { id: "read", text: "The assistant says what it sees in that panel's own readings. Read it, then select Next.", hint: "Scroll the chat to see all of it.", chat: true },
    ],
  },
  {
    id: "taster",
    title: "A quick look",
    steps: [
      { id: "range", target: help("range"), text: "Every panel reads the same time range. Choose a different one.", hint: "The buttons from 15m to 7d.", gesture: "press", done: (now, start) => now.range !== start.range },
      { id: "silent", target: help("silent"), text: "Select the count of devices that are not reporting, to see what it means.", hint: "At the foot of a panel.", gesture: "press", done: (now) => now.silentNoteOpen },
      { id: "orbit", target: help("views"), text: "Select Orbit in the sidebar for the health summary.", hint: "Under Dashboards, in the sidebar.", gesture: "press", done: (now) => now.view === "orbit" },
    ],
  },
];

export const lessonById = (id: string): Lesson | undefined => LESSONS.find((l) => l.id === id);

export const GOALS = [
  { id: "problem", label: "Find a problem", lessons: ["wrong", "closer", "investigate"] },
  { id: "build", label: "Build a dashboard", lessons: ["ask", "yours", "views"] },
  { id: "look", label: "Just looking", lessons: ["taster"] },
] as const satisfies readonly { id: string; label: string; lessons: readonly LessonId[] }[];
