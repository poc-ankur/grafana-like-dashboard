/**
 * Is this message a question about the data, and what kind?
 *
 * A question gets an answer in the chat; a description ("battery temperature by
 * model") gets a panel. Only the kind of question is read here. Which reading
 * it is about goes through the same matching as a panel request does, so the
 * two can never disagree about what "battery temperature" means.
 */

import { devicesIn, getDevice } from "../../../shared/catalog/fleet";
import { VIZ_IDS } from "../../../shared/charts/vizIds";
import { QUESTIONS } from "./intent";
import { namedDevice, readingWords } from "./request";

export const ASKS = [...QUESTIONS, "summary"] as const;
export type Ask = (typeof ASKS)[number];

const DEVICES = "devices?|trucks?|vehicles?|scooters?|bikes?|racks?|servers?|units?|ones?";
const LEAD = /^(?:(?:and|so|ok|okay|but|then|hey|please|now)[\s,]+)*/i;
const QUESTION = /^(which|who|what|what's|whats|how|how's|is|are|was|were|did|does|do|has|have|why|when|any|tell me|can you tell me)\b/;
const SUMMARY = /^(investigate|explain|summari[sz]e|analy[sz]e|look into|tell me about)\b/;
/** Asks to see something, however it is phrased: that is a panel. */
const WANTS_PANEL = new RegExp(`\\b(show|plot|draw|chart|graph|panel|map|add|create|build|make|${VIZ_IDS.join("|").toLowerCase()})\\b|^where\\b|^(what|how) about\\b`);
const HOT = /\boverheat(ing|ed|s)?\b|\b(running |too )hot\b/;
const OVER = /\b(over|above|past|beyond|exceed\w*|cross(ed|ing)?|at|near|outside)\s+(the|their|its|a|any)?\s*(\w+\s+){0,4}(limits?|thresholds?)\b|\btoo high\b|\b(is|are|at|in) (critical|warning)\b/;
const HIGHEST = /\b(highest|hottest|most|max(imum)?|top|worst|fastest|largest|biggest|high)\b/;
const LOWEST = /\b(lowest|coldest|coolest|least|min(imum)?|slowest|smallest|low)\b/;
const WHY = /\bwhy\b|^when did\b|\bwhat('s| has| is)?\s+(caused|causing|changed|happened)\b|\b(rising|falling|increasing|decreasing|dropping|climbing|going (up|down))\b/;
const SILENT = /\b(not (reporting|online|connected|sending)|offline|silent|stopped (reporting|sending)|disconnected|online|reporting|connected)\b/;
const HEALTH =
  /\b(anything|something|everything) (is |looks? |look )?(wrong|broken|unusual|ok|okay|fine|all ?right|to worry about|i should)\b|\bany (problems?|issues?|trouble)\b|\bwhat('s| is) wrong\b|^how('s| is| are) (my|the|our|this) (fleet|project|devices|trucks|scooters|vehicles)( doing| today| now)?\W*$|\b(fleet|project|overall) health\b/;
const HOW_MANY_DEVICES = new RegExp(`^how many (${DEVICES})( (are there|(do|have) (i|we) (have|got)|(is|are) (there|live)))?( in (this|the|my) (project|fleet))?\\W*$`);
const WHICH_GROUP = /\bwhich (model|region|corridor|cohort|firmware)\b/;

export interface Question {
  ask: Ask;
  /** "Which model…": compare the groups, not the devices. */
  groupBy?: "model" | "region" | "cohort" | "firmware";
}

/** Null when the message is not a question about the data. */
export function readQuestion(prompt: string): Question | null {
  const text = prompt.trim().replace(LEAD, "").toLowerCase();
  if (SUMMARY.test(text)) return { ask: "summary" };
  if (!QUESTION.test(text) || WANTS_PANEL.test(text)) return null;
  if (HEALTH.test(text)) return { ask: "health" };
  if (WHY.test(text)) return { ask: "why" };
  const group = WHICH_GROUP.exec(text)?.[1];
  if (group) return { ask: "level", groupBy: group === "corridor" ? "region" : (group as Question["groupBy"]) };
  if (HOW_MANY_DEVICES.test(text) || SILENT.test(text)) return { ask: "silent" };
  if (HOT.test(text) || OVER.test(text)) return { ask: "over" };
  // "What is the maximum speed" is one figure; "which scooter is fastest" and
  // "how many are low" are about devices.
  if (/^(which|who|how many|any|are any|is any)\b/.test(text)) {
    if (LOWEST.test(text)) return { ask: "lowest" };
    if (HIGHEST.test(text) || /^which\b/.test(text)) return { ask: "highest" };
  }
  return { ask: "level" };
}

const ASKING =
  /\b(which|who|whose|what|when|did|does|do|has|have|had|why|how|many|much|any|anything|tell me|can you|you|rising|rises?|rose|falling|falls?|fell|increas\w*|decreas\w*|dropp?(ing|ed|s)?|climbing|going|up|down|chang(ed|ing)|happen(ed|ing)|caus(ed|ing)|start(ed)?|began|above|past|beyond|exceed\w*|cross(ed|ing)?|near|outside|limits?|thresholds?|critical|warning|worst|top|most|least|biggest|largest|smallest|too|high|low(?! (?:soc|battery|charge|fuel))|their|its|them|those|these|and|so|but|then|about|investigate|explain|summari[sz]e|analy[sz]e|look into|one|ones|got|doing|ok|okay|fine|compared?|model|region|corridor|cohort(?! [a-z0-9]\b)|firmware(?= (?:has|is|have|versions?)))\b/gi;

/**
 * The question with the asking taken out: "which scooters have the highest
 * motor temperature" → "scooters the highest motor temperature". What is left
 * reads like a panel request, and is matched like one.
 */
export function withoutAsking(prompt: string): string {
  return prompt
    .replace(/\b(what|how|who|when)['’]s\b/gi, " ")
    .replace(/\b(fastest|slowest)\b/gi, " speed ")
    .replace(/\bcoldest|coolest\b/gi, " lowest temperature ")
    .replace(/\b(over|at) (the|their|its|a|any) (?=(\w+ ){0,4}(limit|threshold))/gi, " ")
    .replace(ASKING, " ")
    .replace(/[?!.]+\s*$/, "")
    .replace(/\s+/g, " ")
    .trim();
}

/** True when the question names no reading of its own: "why?", "which are
 *  highest?". It is then about whatever the conversation is about. */
export function namesNoReading(prompt: string, fleetId: string): boolean {
  const rest = withoutAsking(prompt);
  return readingWords(rest, fleetId).replace(/\b(rack|unit|server|value|number|figure|fleet|project)s?\b/g, " ").trim() === "";
}

export interface AskedPlace {
  fleetId: string;
  region: string | null;
  deviceId: string | null;
}

/** "Apart from HAUL-TRK-0042", "except Pune": what is left out, as written. */
export function leavesOut(prompt: string): string | null {
  return /\b(?:apart from|aside from|except(?: for)?|excluding|other than|without|but not|not counting|ignoring|besides)\s+(?:the\s+|in\s+)?[a-z0-9–-]+/i.exec(prompt)?.[0] ?? null;
}

/** Where a question looks: the scope at the top, narrowed by a device or a
 *  region it names. An answer names its scope, so narrowing is never silent. */
export function placeAsked<P extends AskedPlace>(prompt: string, place: P): P {
  // Looking only at the one place it asked to leave out is the opposite answer.
  prompt = prompt.replace(leavesOut(prompt) ?? /$^/, " ");
  const id = namedDevice(prompt)?.toUpperCase();
  const device = id ? getDevice(id) : undefined;
  if (device) return { ...place, fleetId: device.fleetId, region: null, deviceId: device.id };
  const text = prompt.toLowerCase();
  const regions = [...new Set(devicesIn(place.fleetId).map((d) => d.region))];
  const named = regions.filter((r) =>
    r
      .toLowerCase()
      .split(/[^a-z]+/)
      .some((w) => w.length > 3 && w !== "south" && new RegExp(`\\b${w}\\b`).test(text)),
  );
  const [region] = named;
  return region && named.length === 1 ? { ...place, region, deviceId: null } : place;
}
