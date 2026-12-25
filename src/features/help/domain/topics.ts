/**
 * Everything Help says, as one typed list.
 *
 * Help goes out of date silently, so what can be checked is data here and not
 * prose in a component: chart types and views are built from the lists the app
 * itself uses, `commands` ties a topic to the command palette, and `target` to a
 * control on the page. Tests fail when a command has no topic (CommandPalette)
 * or a target is not on the page (e2e/help.spec.ts).
 *
 * Share and Auto-fit are switched off (app/featureFlags.ts), so they are not
 * mentioned.
 */

import type { HelpTarget } from "../../../shared/help/targets";
import { VIZ_HELP } from "../../../shared/charts/vizHelp";
import { VIZ_IDS, VIZ_LABELS } from "../../../shared/charts/vizIds";
import { DASH_VIEWS } from "../../dashboards/domain/panelSpec";
import { DASH_VIEW_HINTS, DASH_VIEW_LABELS } from "../../dashboards/views/labels";

export const HELP_SECTIONS = [
  { id: "start", title: "Start here" },
  { id: "around", title: "Finding your way" },
  { id: "reading", title: "Reading the data" },
  { id: "charts", title: "Chart types" },
  { id: "asking", title: "Asking" },
  { id: "panels", title: "Changing panels" },
  { id: "shortcuts", title: "Keyboard shortcuts" },
  { id: "demo", title: "Demo tools" },
] as const;
export type HelpSectionId = (typeof HELP_SECTIONS)[number]["id"];

export interface HelpTopic {
  id: string;
  section: Exclude<HelpSectionId, "shortcuts">;
  title: string;
  body: string;
  /** The same action by each means, where they differ. */
  ways?: { by: "Mouse" | "Touch" | "Keyboard"; how: string }[];
  /** Things to type. A test reads each one with the assistant's own parser. */
  says?: string[];
  /** Other words a user might search for. */
  words?: string;
  target?: HelpTarget;
  /** Why the target may not be on the page. */
  absent?: string;
  /** Command palette ids this topic covers. One ending in "-" covers a family. */
  commands?: string[];
}

export const HELP_TOPICS: readonly HelpTopic[] = [
  {
    id: "start-ask",
    section: "start",
    title: "1. Ask for what you want to see",
    body: "Type a question, such as “How many devices are not reporting?”, or describe a panel, such as “pack temperature by region”. You see a preview first, and nothing is added until you say so.",
    target: "ask",
    words: "walkthrough tour guide what is this",
    commands: ["ask", "guide", "what-is"],
  },
  {
    id: "start-check",
    section: "start",
    title: "2. Check what is missing",
    body: "The foot of a panel says how many devices are not reporting. Their old values are left out, so check this before you trust an average.",
    target: "silent",
    absent: "It appears at the foot of a panel only when some of its devices have stopped reporting.",
  },
  {
    id: "start-expand",
    section: "start",
    title: "3. Open a panel to understand it",
    body: "The expanded view says how to read the chart, what is measured, its limits, and how fresh the data is.",
    target: "expand",
  },

  {
    id: "project",
    section: "around",
    title: "Choose a project",
    body: "A project is one group of devices. Changing it moves every panel to that project and clears the device and region.",
    words: "fleet tenant customer",
    target: "project",
    commands: ["fleet-"],
  },
  {
    id: "device",
    section: "around",
    title: "Look at one device",
    body: "Pick a device here, or select one in a table or on the map. The whole dashboard then shows that device. “Back to fleet”, at the top, returns to all of them.",
    words: "vehicle single all devices",
    target: "device",
    commands: ["fleet-scope"],
  },
  {
    id: "region",
    section: "around",
    title: "Narrow to a region",
    body: "Shows only the devices in one region.",
    target: "region",
    absent: "The region filter appears only in projects with more than one region.",
  },
  {
    id: "range",
    section: "around",
    title: "Change the time range",
    body: "Applies to every panel at once. You can also type it: “last 7 days”.",
    words: "hours days window period",
    target: "range",
    commands: ["range-"],
  },
  {
    id: "live",
    section: "around",
    title: "Pause live updates",
    body: "Panels refresh every five seconds. Pause to hold the numbers still while you read them, and select it again to resume.",
    words: "refresh stop resume",
    target: "live",
    commands: ["live"],
  },
  {
    id: "dashboard",
    section: "around",
    title: "Open another dashboard",
    body: "Each dashboard is made for a project, so opening one also changes the project.",
    words: "switch",
    target: "dashboard",
    commands: ["dash-"],
  },
  {
    id: "views",
    section: "around",
    title: "Four views of the same panels",
    body:
      DASH_VIEWS.map((v) => `${DASH_VIEW_LABELS[v]}: ${DASH_VIEW_HINTS[v]}`).join(" ") +
      ". Each view keeps its own layout, so moving a panel in one leaves the others alone.",
    words: "layout style " + DASH_VIEWS.join(" "),
    target: "views",
    commands: ["view-"],
  },
  {
    id: "commands",
    section: "around",
    title: "Do anything by typing",
    body: "Press Ctrl and K, or select Commands at the top of the page, then type part of what you want: a project, a time range, a view.",
    words: "palette keyboard cmd search",
    commands: ["help", "shortcuts"],
  },
  {
    id: "address",
    section: "around",
    title: "Keep or send what you are looking at",
    body: "The page address holds the project, device, time range and view, so you can bookmark it or send it. Changes to panels are saved in this browser only and are not in the address.",
    words: "link url share bookmark saved",
  },
  {
    id: "look",
    section: "around",
    title: "Light, dark and more room",
    body: "Switch the theme or shrink the navigation to icons, at the foot of the sidebar. Both are remembered.",
    words: "theme sidebar collapse",
    target: "theme",
    commands: ["theme", "sidebar"],
  },

  {
    id: "limits",
    section: "reading",
    title: "Amber and red",
    body: "Amber means a value has reached its warning limit, and red its critical limit. Open a panel to see its exact limits. Some readings have none.",
    words: "colour color threshold warning critical",
    target: "expand",
  },
  {
    id: "silent",
    section: "reading",
    title: "Devices not reporting",
    body: "A device that has sent nothing for over three of its reporting intervals is called silent. It is left out of the figures and never drawn as zero. Select the count to read more.",
    words: "silent offline missing dead",
    target: "silent",
    absent: "It appears at the foot of a panel only when some of its devices have stopped reporting.",
  },
  {
    id: "stale",
    section: "reading",
    title: "“Stale” on a panel",
    body: "The newest reading is older than expected, so the panel may not show the present. The badge says when the last data came in.",
    words: "old fresh last data dashed",
  },
  {
    id: "unusual",
    section: "reading",
    title: "Rings on a line chart",
    body: "A ring marks an unusual value: one far from that line's own average over the chosen time. It may still be within its limits. At most six are marked.",
    words: "outlier circle anomaly spike",
  },
  {
    id: "map",
    section: "reading",
    title: "Using a map",
    body: "Search for a device, or select a marker. Play moves through the time range. Drag to move around.",
    ways: [
      { by: "Mouse", how: "Hold Ctrl and turn the wheel to zoom." },
      { by: "Touch", how: "Use the + and − buttons to zoom." },
    ],
    words: "zoom playback location gps",
  },
  {
    id: "topology",
    section: "reading",
    title: "Finding which group has a problem",
    body: "In Topology, select a group to see its health and its devices. Groups run from the fleet to region, model and firmware.",
    words: "node graph firmware model",
  },

  ...VIZ_IDS.map(
    (id): HelpTopic => ({ id: `chart-${id}`, section: "charts", title: VIZ_LABELS[id], body: VIZ_HELP[id], words: "how to read chart" }),
  ),

  {
    id: "ask-refine",
    section: "asking",
    title: "Change a preview by asking",
    body: "Follow up in your own words, and add the panel when it looks right.",
    says: ["by region", "make it a bar chart", "last hour"],
    words: "refine follow up",
    target: "ask",
  },
  {
    id: "ask-move",
    section: "asking",
    title: "Move around by asking",
    body: "These move the whole dashboard, and can be undone in the conversation.",
    says: ["last 7 days", "open Truck Operations", "ledger view"],
    words: "navigate type",
    target: "ask",
  },
  {
    id: "ask-delete",
    section: "asking",
    title: "Delete a panel by asking",
    body: "Name the panel. It is removed, and Undo is offered in the conversation.",
    says: ["delete the average charge panel"],
    words: "remove undo",
    target: "ask",
  },
  {
    id: "ask-investigate",
    section: "asking",
    title: "Ask why a panel looks as it does",
    body: "Investigate, at the foot of a panel, asks the assistant to look into that panel.",
    ways: [
      { by: "Mouse", how: "Point at the panel and the button appears." },
      { by: "Touch", how: "The button is always there." },
    ],
    words: "explain cause",
    target: "investigate",
  },
  {
    id: "ask-history",
    section: "asking",
    title: "Go back to an earlier conversation",
    body: "Open the assistant, then its history, to reopen, rename or delete a conversation.",
    words: "chat past",
    target: "assistant",
  },

  {
    id: "panel-add",
    section: "panels",
    title: "Add a panel",
    body: "Select New panel and describe it. Check the preview, then add it. It appears in all four views.",
    words: "create new",
    target: "new-panel",
  },
  {
    id: "panel-edit",
    section: "panels",
    title: "Edit or copy a panel",
    body: "The three dots hold Edit and Duplicate. While you edit, changes show straight away, and Escape undoes them.",
    words: "title chart type options menu",
    target: "panel-menu",
  },
  {
    id: "panel-move",
    section: "panels",
    title: "Move a panel",
    body: "The other panels make room as you go.",
    ways: [
      { by: "Mouse", how: "Drag the panel by its header." },
      { by: "Touch", how: "Drag the panel by its header." },
      { by: "Keyboard", how: "Go to the panel, press Space, use the arrow keys, then press Space again." },
    ],
    words: "drag arrange reorder layout",
    target: "move-panel",
    absent: "There is not enough width to move panels just now. Use a wider screen, or close a side panel.",
  },
  {
    id: "panel-resize",
    section: "panels",
    title: "Resize a panel",
    body: "Each view keeps its own sizes.",
    ways: [
      { by: "Mouse", how: "Drag the panel's bottom right corner." },
      { by: "Touch", how: "Drag the panel's bottom right corner." },
      { by: "Keyboard", how: "Go to the panel, press Space, then hold Shift and use the arrow keys." },
    ],
    words: "bigger smaller size",
    target: "resize-panel",
    absent: "There is not enough width to resize panels just now. Use a wider screen, or close a side panel.",
  },
  {
    id: "panel-remove",
    section: "panels",
    title: "Remove from this view, or delete",
    body: "Remove from this view hides a panel here and leaves it in your other views. Delete takes it out of every view. You can undo a delete, at the foot of the page, straight after.",
    words: "hide undo",
    target: "panel-menu",
  },
  {
    id: "panel-back",
    section: "panels",
    title: "Bring a removed panel back",
    body: "Panels removed from a view are listed below its last panel. Select Show here to bring one back.",
    words: "hidden restore show",
    target: "hidden-panels",
    absent: "The list appears below the last panel only when this view has hidden panels.",
  },
  {
    id: "panel-reset",
    section: "panels",
    title: "Start a dashboard over",
    body: "“Reset this dashboard”, in the command list (Ctrl and K), puts back the panels it came with and discards yours. You can undo it until your next change.",
    words: "restore original default",
    commands: ["seed"],
  },

  {
    id: "demo-states",
    section: "demo",
    title: "See slow, empty and failed panels",
    body: "Commands starting with “Demo” make every panel slow, empty or failed, to show how each looks. They change no data. A label at the top says when one is on, and selecting it turns it off.",
    words: "error fault force test",
    commands: ["fault-"],
  },
  {
    id: "demo-speed",
    section: "demo",
    title: "Speed test dashboard",
    body: "Opens a dashboard of 24 panels, to check speed. Resetting it takes it away.",
    words: "stress performance",
    commands: ["stress"],
  },
];

export interface Shortcut {
  /** Pressed together. */
  keys: string[];
  does: string;
}

export const SHORTCUTS: readonly Shortcut[] = [
  { keys: ["?"], does: "Open this list" },
  { keys: ["Ctrl", "K"], does: "Open the command list" },
  { keys: ["Tab"], does: "Go to the next panel or control" },
  { keys: ["Space"], does: "Pick up the panel you are on, or put it down" },
  { keys: ["Arrow keys"], does: "Move the panel you picked up" },
  { keys: ["Shift", "Arrow keys"], does: "Resize the panel you picked up" },
  { keys: ["Ctrl", "Wheel"], does: "Zoom a map" },
  { keys: ["Esc"], does: "Close what is open, or undo the edit in progress" },
];

const squash = (text: string) => text.toLowerCase().replace(/[’']/g, "'").trim();

/** Topics holding every word typed, in the title, the text or the other words. */
export function searchTopics(query: string, topics: readonly HelpTopic[] = HELP_TOPICS): readonly HelpTopic[] {
  const words = squash(query).split(/\s+/).filter(Boolean);
  if (words.length === 0) return topics;
  return topics.filter((t) => {
    const text = squash([t.title, t.body, t.words ?? "", ...(t.says ?? []), ...(t.ways ?? []).flatMap((w) => [w.by, w.how])].join(" "));
    return words.every((w) => text.includes(w));
  });
}

export function searchShortcuts(query: string): readonly Shortcut[] {
  const words = squash(query).split(/\s+/).filter(Boolean);
  return SHORTCUTS.filter((s) => words.every((w) => squash(`${s.keys.join(" ")} ${s.does} keyboard shortcut`).includes(w)));
}

/** The topic that explains a command, by its id in the command palette. An exact
 *  id wins over a family, so "fleet-scope" is not taken for a project. */
export function topicForCommand(commandId: string): HelpTopic | undefined {
  return (
    HELP_TOPICS.find((t) => t.commands?.includes(commandId)) ??
    HELP_TOPICS.find((t) => t.commands?.some((c) => c.endsWith("-") && commandId.startsWith(c)))
  );
}
