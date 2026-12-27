/**
 * Is this message a question about using the app, and about what? Word matching,
 * so it works with no AI key. It errs on the side of saying no: the same box
 * takes questions about the fleet ("how many are offline?") and panel requests,
 * and those must go on working.
 */

/** The words that bring up each topic. Ids from shared/help/guideIds.ts. */
export const ASK_WORDS: Record<string, readonly string[]> = {
  "lesson-taster": ["walk me through", "show me around", "teach me", "tour", "walkthrough", "get started"],
  "start-ask": ["ask a question", "ask for", "what can i ask", "what can i type"],
  project: ["project", "tenant", "fleet"],
  device: ["one device", "single device", "one vehicle", "back to fleet", "all devices"],
  region: ["region"],
  range: ["time range", "change the range", "change the time", "time window", "period"],
  live: ["pause", "live", "refresh", "freeze", "stop updating"],
  dashboard: ["another dashboard", "switch dashboard", "open a dashboard"],
  views: ["view", "views", "orbit", "ledger", "layout style"],
  commands: ["command", "commands", "palette", "ctrl k"],
  address: ["bookmark", "share", "link", "url", "send this", "saved"],
  look: ["dark", "light", "theme", "sidebar", "collapse"],
  limits: ["amber", "red", "critical", "warning", "limit", "limits", "colour", "color", "threshold"],
  silent: ["silent", "not reporting"],
  stale: ["stale"],
  unusual: ["ring", "rings", "circle", "circles", "outlier", "unusual"],
  map: ["map", "zoom"],
  topology: ["topology"],
  "chart-timeseries": ["line chart"],
  "chart-stat": ["single stat"],
  "chart-bar": ["bar chart"],
  "chart-table": ["table"],
  "chart-stateTimeline": ["state timeline", "timeline"],
  "chart-gauge": ["gauge", "dial"],
  "chart-histogram": ["histogram"],
  "chart-donut": ["donut"],
  "chart-boxPlot": ["box plot", "whisker", "whiskers"],
  "chart-heatmap": ["heatmap"],
  "chart-rangeBars": ["range bars"],
  "chart-uptimeStrip": ["uptime strip", "uptime"],
  "chart-funnel": ["funnel"],
  "chart-treemap": ["treemap"],
  "chart-calendar": ["calendar"],
  "chart-energyBridge": ["energy bridge"],
  "chart-bubbleScatter": ["bubble", "scatter"],
  "chart-radar": ["radar", "spoke"],
  "chart-map": ["map chart", "hollow ring"],
  "ask-investigate": ["investigate"],
  "ask-history": ["conversation", "conversations", "chat history", "earlier chat"],
  "panel-add": ["add a panel", "new panel", "create a panel", "add panel", "add a chart"],
  "panel-edit": ["edit a panel", "edit", "rename a panel", "duplicate", "copy a panel", "three dots"],
  "panel-move": ["move", "drag", "rearrange", "reorder"],
  "panel-resize": ["resize", "bigger", "smaller"],
  "panel-remove": ["delete a panel", "remove a panel", "delete", "remove", "undo"],
  "panel-back": ["bring back", "hidden", "restore a panel", "removed panel"],
  "panel-reset": ["reset", "start over"],
  "demo-states": ["demo"],
  "demo-speed": ["speed test"],
};

const squash = (text: string) => ` ${text.toLowerCase().replace(/[^a-z0-9]+/g, " ").trim()} `;
/** Openings that ask about the app. "How many" and "which" ask about the fleet. */
const HOW_TO = /^ (how (do|can|to|should) |how does |where (do|can|is|are) (i|the|my) |what (is|are|does|do) |what can i |can i |why (can t|cant|is there|does the) |help )/;
const WALK = /^ ((please )?(walk me|show me around|teach me|give me a (tour|walkthrough))|start (the )?(tour|walkthrough)|tour )/;

/** The best topic id, "" for a how-to question nothing matches, or null when the
 *  message is not about using the app. */
export function matchGuide(prompt: string): string | null {
  const text = squash(prompt);
  if (WALK.test(text)) return "lesson-taster";
  if (!HOW_TO.test(text)) return null;
  let best = "";
  let length = 0;
  for (const [id, words] of Object.entries(ASK_WORDS)) {
    for (const word of words) {
      // The longest phrase found is the most specific.
      if (word.length > length && text.includes(` ${word} `)) {
        best = id;
        length = word.length;
      }
    }
  }
  if (best) return best;
  return /^ how (do|can) i /.test(text) ? "" : null;
}

/** The topics sharing the most words with a question that matched none. */
export function closest(prompt: string, count = 3): string[] {
  const words = squash(prompt).trim().split(" ").filter((w) => w.length > 3);
  const scored = Object.entries(ASK_WORDS).map(([id, phrases]) => ({ id, n: words.filter((w) => phrases.some((p) => p.includes(w.slice(0, 4)))).length }));
  const hits = scored.filter((s) => s.n > 0).sort((a, b) => b.n - a.n).map((s) => s.id);
  return [...new Set([...hits, "start-ask", "panel-add", "silent"])].slice(0, count);
}
