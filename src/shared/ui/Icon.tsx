/**
 * The one place an icon is drawn (docs/adr/0003-font-awesome-icon-font.md).
 *
 * Callers pass a name from a closed union instead of writing `fa-*` classes, so
 * the union is the inventory of icons the product uses and a misspelt or
 * removed icon is a type error, not a silently blank square. Icons are
 * decorative and always `aria-hidden`: anything that matters has text or an
 * `aria-label` beside it.
 */

const ICONS = {
  add: "plus",
  collapseNav: "angles-left",
  expandNav: "angles-right",
  arrowOut: "arrow-up-right-from-square",
  board: "grip",
  caretDown: "caret-down",
  caretUp: "caret-up",
  check: "check",
  chevronLeft: "chevron-left",
  chevronRight: "chevron-right",
  clock: "clock",
  close: "xmark",
  compress: "down-left-and-up-right-to-center",
  dashboards: "table-columns",
  delete: "trash",
  dot: "circle",
  duplicate: "clone",
  edit: "pen",
  error: "circle-exclamation",
  expand: "up-right-and-down-left-from-center",
  eye: "eye",
  eyeOff: "eye-slash",
  grip: "grip-vertical",
  help: "circle-question",
  ledger: "table-list",
  logout: "right-from-bracket",
  menu: "bars",
  moon: "moon",
  more: "ellipsis",
  orbit: "bullseye",
  password: "key",
  pause: "pause",
  play: "play",
  search: "magnifying-glass",
  send: "arrow-up",
  stop: "stop",
  share: "share-nodes",
  sparkle: "wand-magic-sparkles",
  sun: "sun",
  tip: "lightbulb",
  topology: "diagram-project",
  users: "users",
  // One per visualization type, for the editor's chart picker.
  vizBar: "bars-staggered",
  vizBox: "arrows-left-right-to-line",
  vizBubble: "braille",
  vizCalendar: "calendar-days",
  vizDonut: "chart-pie",
  vizEnergy: "bolt",
  vizFunnel: "filter",
  vizGauge: "gauge-high",
  vizGeo: "location-dot",
  vizHeatmap: "table-cells",
  vizHistogram: "chart-column",
  vizLine: "chart-line",
  vizRadar: "crosshairs",
  vizRange: "arrows-up-down",
  vizStat: "hashtag",
  vizStates: "timeline",
  vizTable: "table",
  vizTreemap: "table-cells-large",
  vizUptime: "grip-lines",
} as const;

export type IconName = keyof typeof ICONS;

export function Icon({ name, className = "" }: { name: IconName; className?: string }) {
  return <i aria-hidden="true" className={`fa-solid fa-${ICONS[name]} ${className}`.trim()} />;
}
