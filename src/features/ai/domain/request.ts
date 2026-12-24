/**
 * What a sentence asks for, apart from which reading it names.
 *
 * The parser used to look only for a reading, so "delete the speed panel" was a
 * request for speed and "from Delhi" vanished. This reads the rest: whether it
 * is a request for a new panel at all, the details it states (chart, grouping,
 * aggregation, cohort, range), and the parts no panel can honour, which are
 * reported rather than dropped.
 */

import type { VizId } from "../../../shared/charts/vizIds";
import { FLEETS, devicesIn, getDevice, getFleet } from "../../../shared/catalog/fleet";
import { RANGES, type RangeKey } from "../../../shared/time";

/* ---------------------------------------------------------------- intent */

export type Intent = "panel" | "edit" | "chat";

const EDIT: RegExp[] = [
  /^(please\s+)?(now\s+)?(delete|remove|hide|undo|redo|rename|move|resize|duplicate)\b/,
  /\b(make|change|turn|switch|convert|split|group|sort|set) (it|that|them|this(?! (week|month|day|hour|morning)))\b(?!')/,
  /\b(make|change|turn|switch|convert|split|group|sort|set|update|edit) (the|this|that|my) (.*\b)?(panel|chart|graph)\b/,
  /\b(call|name|title|rename) (it|this|that)\b/,
  /^(show|plot) (it|that) (as|by|in|for)\b/,
];

const CHAT: RegExp[] = [
  /^(hi|hello|hey|thanks|thank you|help|good (morning|afternoon|evening))\b[\s!.,?]*$/,
  /\bwhat can (you|i) (do|ask)\b/,
  /\bhow (do|does|can) (i|this|it) (work|use)\b/,
  /\bwho are you\b/,
];

/** `edit` is about a panel that already exists; `chat` is about the assistant. */
export function readIntent(prompt: string): Intent {
  const text = prompt.toLowerCase().trim();
  if (EDIT.some((re) => re.test(text))) return "edit";
  if (CHAT.some((re) => re.test(text))) return "chat";
  return "panel";
}

/* --------------------------------------------------------------- details */

export interface RequestDetails {
  /** A chart type named outright. */
  viz?: VizId;
  aggregation?: "avg" | "min" | "max" | "sum" | "p95";
  groupBy?: "fleet" | "region" | "model" | "firmware" | "cohort" | "device";
  /** As written, so "cohort z" can be reported rather than ignored. */
  cohort?: string;
  range?: RangeKey;
  /** "which devices": wants devices listed. */
  listsDevices: boolean;
  /** "right now": wants one number, not a history. */
  wantsNow: boolean;
}

const VIZ_WORDS: ReadonlyArray<readonly [RegExp, VizId]> = [
  [/\btable\b|\blist\b/, "table"],
  [/\bbars?\b/, "bar"],
  [/\bgauge\b|\bdial\b/, "gauge"],
  [/\bhistogram\b|\bdistribution\b|\bspread\b/, "histogram"],
  [/\b(donut|doughnut|pie)\b/, "donut"],
  [/\bheat ?map\b/, "heatmap"],
  [/\btreemap\b/, "treemap"],
  [/\bbox ?plot\b/, "boxPlot"],
  [/\bcalendar\b/, "calendar"],
  [/\btimeline\b/, "stateTimeline"],
  [/\bline (chart|graph)\b/, "timeseries"],
];

const AGGREGATION_WORDS: ReadonlyArray<readonly [RegExp, NonNullable<RequestDetails["aggregation"]>]> = [
  // Average first: "average max cell temperature" names a reading called max.
  [/\b(average|avg|mean)\b/, "avg"],
  [/\bp95\b|\b95th\b/, "p95"],
  [/\bmax(imum)?\b|\bhottest\b|\bhighest\b|\bpeak\b/, "max"],
  // Not the "min" of "last 15 min".
  [/(?<!\d\s*)\bmin(imum)?\b|\blowest\b/, "min"],
  [/\btotal\b|\bsum\b/, "sum"],
];

const GROUP = /\b(?:by|per|for each) (model|region|corridor|firmware|fleet|project|cohort|device)s?\b/;
const WHICH = /\bwhich (devices?|trucks?|vehicles?|scooters?|bikes?)\b/;
const NOW = /\b(right now|latest|single number|stat)\b|(?<!pack )\bcurrent(ly)?\b/;

const firstMatch = <T,>(text: string, table: ReadonlyArray<readonly [RegExp, T]>): T | undefined => table.find(([re]) => re.test(text))?.[1];

export function readDetails(prompt: string): RequestDetails {
  const text = prompt.toLowerCase();
  const group = GROUP.exec(text)?.[1];
  return {
    viz: firstMatch(text, VIZ_WORDS),
    aggregation: firstMatch(text, AGGREGATION_WORDS),
    groupBy: group === "corridor" ? "region" : group === "project" ? "fleet" : (group as RequestDetails["groupBy"]),
    cohort: /\bcohort\s+([a-z0-9])\b/.exec(text)?.[1]?.toUpperCase(),
    range: detectRange(text),
    listsDevices: WHICH.test(text),
    wantsNow: NOW.test(text),
  };
}

export function detectRange(text: string): RangeKey | undefined {
  if (/\b(15|fifteen)\s*(m|mins?|minutes?)\b/.test(text)) return "15m";
  if (/\b(1|one)\s*(h|hr|hour)\b|\b(last|past) hour\b/.test(text)) return "1h";
  if (/\b(6|six)\s*(h|hrs?|hours?)\b/.test(text)) return "6h";
  if (/\b(24|twenty.?four)\s*(h|hrs?|hours?)\b|\b(1|one)\s*(d|day)\b|(?<!\d\s*)\bday\b|\btoday\b/.test(text)) return "24h";
  if (/\b(7|seven)\s*(d|days?)\b|\b(1|one)\s*(w|week)\b|(?<!\d\s*)\bweek\b/.test(text)) return "7d";
  return undefined;
}

/* --------------------------------------------- parts a panel cannot honour */

export interface Unapplied {
  /** An answer can do some of these (look at one place, list only hot devices),
   *  so it needs to know which is which. */
  about: "place" | "device" | "kind" | "time" | "why" | "hot";
  part: string;
  reason: string;
}

const TIME = /\b\d+\s*(m|mins?|minutes?|h|hrs?|hours?|d|days?|w|weeks?|months?|years?)\b|\b(last|past|this|previous) (month|quarter|year)\b|\byesterday\b/;
const TRUCKS = /\b(trucks?|lorry|lorries)\b/;
const SCOOTERS = /\b(scooters?|bikes?|two.wheelers?)\b/;
const HOT = /\b(overheat(ing|ed|s)?|(running |too )hot)\b/;

/** Place names a request could mean, from the catalog: "Delhi NCR" → "delhi". */
function placesFor(fleetId: string): string[] {
  const names = new Set([...FLEETS.map((f) => f.region), ...devicesIn(fleetId).map((d) => d.region), "Bangalore"]);
  return [...new Set([...names].flatMap((n) => n.toLowerCase().split(/[^a-z]+/)).filter((w) => w.length > 3 && w !== "south"))];
}

function namedPlace(text: string, fleetId: string): string | undefined {
  return placesFor(fleetId).find((place) => new RegExp(`\\b${place}\\b`).test(text));
}

/** A device named by its full id. */
export function namedDevice(prompt: string): string | undefined {
  return prompt.match(/\b[a-z0-9]+(?:-[a-z0-9]+)+\b/gi)?.find((word) => getDevice(word.toUpperCase()));
}

export function readUnapplied(prompt: string, fleetId: string): Unapplied[] {
  const text = prompt.toLowerCase();
  const out: Unapplied[] = [];

  // A capital after "in" is a place even when it is none of ours: "in Chennai".
  const place = namedPlace(text, fleetId) ?? /\b(?:in|at|near|around|from) ([A-Z][a-z]{3,})\b/.exec(prompt)?.[1]?.toLowerCase();
  if (place) out.push({ about: "place", part: place, reason: "A panel can't be limited to one place. Ask for it “by region” to compare them." });

  const device = namedDevice(text);
  if (device) out.push({ about: "device", part: device, reason: `A panel follows the device picked at the top. Say “open ${device.toUpperCase()}” to pick it.` });

  const kind = getFleet(fleetId)?.kind;
  const vehicle = kind !== "truck" ? TRUCKS.exec(text)?.[0] : undefined;
  const scooter = kind !== "two_wheeler" ? SCOOTERS.exec(text)?.[0] : undefined;
  for (const part of [vehicle, scooter]) {
    if (part && kind) out.push({ about: "kind", part, reason: "The selected project has none, so this reads the project's own devices." });
  }

  const time = detectRange(text) ? undefined : TIME.exec(text)?.[0];
  if (time) out.push({ about: "time", part: time, reason: `Time ranges are ${RANGES.map((r) => r.key).join(", ")}.` });

  const why = /\bwhy\b/.exec(text)?.[0];
  if (why) out.push({ about: "why", part: why, reason: "A panel shows what happened, not the cause." });

  const hot = HOT.exec(text)?.[0];
  if (hot) out.push({ about: "hot", part: hot, reason: "A panel shows every device, not only those over the limit." });

  // Quoted back the way it was typed: “Delhi”, not “delhi”.
  return out.map((u) => {
    const at = text.indexOf(u.part);
    return { ...u, part: prompt.slice(at, at + u.part.length) };
  });
}

/* ---------------------------------------------------- the reading's own words */

/** Two readings asked for in one sentence, or null. Whether each half really
 *  names a reading is for the caller, which has the catalog. */
export function splitReadings(prompt: string): string[] | null {
  const parts = prompt.toLowerCase().split(/\s*,\s*(?:and\s+)?|\s+(?:and|vs\.?|versus|against|with)\s+/).filter(Boolean);
  return parts.length > 1 ? parts : null;
}

const FILLER =
  /\b(i|we|want|need|to|see|give|get|show|me|us|my|our|the|a|an|of|for|over|in|on|at|from|as|by|and|with|is|are|was|were|be|what|whats|which|how|many|much|why|so|there|any|that|this|it|now|right|latest|last|past|chart|graph|panel|please|add|create|plot|compare|draw|make|devices?|vehicles?|only|across|per|each)\b/g;

/**
 * The words left once everything that is not the name of a reading is gone, so a
 * match score measures the reading and not the sentence around it. "Overheating"
 * is a temperature by another name.
 */
export function readingWords(prompt: string, fleetId: string): string {
  const device = namedDevice(prompt);
  let text = (device ? prompt.replace(device, " ") : prompt).toLowerCase().replace(HOT, " temperature ").replace(/\bhottest\b/g, " temperature ");
  text = text.replace(GROUP, " ").replace(/\bcohort\s+[a-z0-9]\b/g, " ");
  const strip = [TIME, TRUCKS, SCOOTERS, ...VIZ_WORDS.map(([re]) => re), ...AGGREGATION_WORDS.map(([re]) => re)];
  for (const re of strip) text = text.replace(new RegExp(re.source, "g"), " ");
  text = text.replace(/\b(today|day|hour|week)\b/g, " ");
  for (const place of placesFor(fleetId)) text = text.replace(new RegExp(`\\b${place}\\b`, "g"), " ");
  return text.replace(FILLER, " ").replace(/[^a-z0-9_]+/g, " ").trim();
}
