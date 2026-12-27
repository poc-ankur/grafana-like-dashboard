/**
 * Requests that move the dashboard instead of making a panel: "last 7 days",
 * "open Truck Operations", "switch to the Pune pilot", "ledger view".
 *
 * Where the dashboard is looking is one value, a Place. A request becomes a
 * patch to it, so several can be made in one sentence, and Undo is going back
 * to the values that were there before.
 *
 * A sentence counts as one of these only when nothing in it is left over, so
 * "speed for the last 24 hours" stays a request for a panel.
 */

import { DASH_VIEWS, type DashView, type PanelSpec } from "../../dashboards/domain/panelSpec";
import { FLEETS, devicesIn, getDevice, getFleet, type FleetKind } from "../../../shared/catalog/fleet";
import { RANGES, type RangeKey } from "../../../shared/time";
import { rangeLabel, readChange } from "./refine";
import { detectRange, namedDevice, readUnapplied } from "./request";

export interface Place {
  dashboardId: string;
  view: DashView;
  fleetId: string;
  region: string | null;
  deviceId: string | null;
  range: RangeKey;
}

export interface DashboardInfo {
  id: string;
  name: string;
  /** The project it opens with. */
  projectId: string | null;
}

export type ControlReading =
  | { kind: "go"; patch: Partial<Place>; notes: string[] }
  | { kind: "choose"; question: string; options: Array<{ label: string; go: Partial<Place> }> }
  | { kind: "say"; text: string };

const capital = (text: string) => text.charAt(0).toUpperCase() + text.slice(1);
const list = (names: readonly string[]) => names.join(", ");

/* ------------------------------------------------------------- moving */

/** Opening a dashboard opens its project, and changing project drops the region
 *  and device, exactly as the controls above the dashboard do. */
export function movePlace(place: Place, patch: Partial<Place>, dashboards: readonly DashboardInfo[]): Place {
  let next = place;
  const openProject = (fleetId: string) => (next = { ...next, fleetId, region: null, deviceId: null });
  if (patch.dashboardId && patch.dashboardId !== next.dashboardId) {
    next = { ...next, dashboardId: patch.dashboardId };
    const project = dashboards.find((d) => d.id === patch.dashboardId)?.projectId;
    if (project && getFleet(project)) openProject(project);
  }
  if (patch.fleetId && patch.fleetId !== next.fleetId) openProject(patch.fleetId);
  return { ...next, ...patch };
}

const KEYS = ["dashboardId", "fleetId", "region", "deviceId", "range", "view"] as const satisfies ReadonlyArray<keyof Place>;

/** What going from one place to another changes, in words. */
export function describeMove(before: Place, after: Place, dashboards: readonly DashboardInfo[]): string[] {
  const words: Record<(typeof KEYS)[number], string> = {
    dashboardId: `Dashboard: ${dashboards.find((d) => d.id === after.dashboardId)?.name ?? after.dashboardId}`,
    fleetId: `Fleet: ${getFleet(after.fleetId)?.name ?? after.fleetId}`,
    region: after.region ? `Region: ${after.region}` : "All regions",
    deviceId: after.deviceId ? `Device: ${after.deviceId}` : "All devices",
    range: `Time range: ${rangeLabel(after.range)}`,
    view: `View: ${capital(after.view)}`,
  };
  return KEYS.filter((k) => before[k] !== after[k]).map((k) => words[k]);
}

/**
 * Where undoing a move leads from here: only what it changed goes back. Null
 * once any of that has been changed again, because going back would then undo
 * something the user did since.
 */
export function placeBefore(move: { before: Place; after: Place }, now: Place, dashboards: readonly DashboardInfo[]): Place | null {
  const changed = KEYS.filter((k) => move.before[k] !== move.after[k]);
  if (changed.some((k) => now[k] !== move.after[k])) return null;
  if (!dashboards.some((d) => d.id === move.before.dashboardId)) return null;
  return { ...now, ...Object.fromEntries(changed.map((k) => [k, move.before[k]])) };
}

/* ------------------------------------------------------------ reading */

const plain = (text: string) => text.toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();

const POLITE = "please|now|can|could|would|you|me|us|the|a|an|my|our|to|into|in|on|at|for|over|lets|let|s|i|want|see|it|just|only|again";
/** Verbs that can only mean going somewhere. "Show" also asks for panels. */
const GO = /\b(switch|open|go|going|take|jump|load|change|move|back)\b/;
const VERBS = "switch|open|go|going|take|jump|load|change|move|back|set|use|select|pick|choose|show|view|look|zoom|out";
const TYPES = "dashboards?|projects?|fleets?|tenants?";
const NARROW = /\b(only|just|filter|narrow|limit|region|corridor)\b/;

const strip = (text: string, words: string) => plain(text).replace(new RegExp(`\\b(${words})\\b`, "g"), " ").replace(/\s+/g, " ").trim();
const emptyWithout = (prompt: string, re: RegExp) => strip(prompt.toLowerCase().replace(re, " "), `${POLITE}|${VERBS}|show|devices?|filters?|and`) === "";

const WHOLE_DASHBOARD = /\b(time (range|window)|range|(the |this )?(whole |entire )?dashboard|everything|(all|every) (the )?panels?|zoom( out| in)?)\b/gi;
const ALL_DEVICES = /\b(all|every) (the )?(devices?|trucks|scooters|vehicles)\b|\bback to (the )?(whole |entire )?(fleet|project)\b|\b(whole|entire) (fleet|project)\b|\b(clear|remove|reset) (the )?device( filter)?\b/i;
const ALL_REGIONS = /\b(all|every) regions?\b|\b(clear|remove|reset) (the )?region( filter)?\b/i;
const NO_FILTERS = /\b(clear|remove|reset) (all )?(the |my )?filters?\b/i;
const OTHER_TIME = /\b\d+\s*(m|mins?|minutes?|h|hrs?|hours?|d|days?|w|weeks?|months?|years?)\b|\b(month|quarter|year|yesterday)\b/i;
const DEVICE_NUMBER = /\b(?:device|truck|scooter|vehicle|bike|unit)\s+#?(\d{1,4})\b/i;
const ID_SHAPED = /\b[a-z]{2,}(?:-[a-z]{2,})+-\d{2,}\b/i;

const KIND_WORDS: Record<FleetKind, string> = { two_wheeler: "scooter bike wheeler", truck: "truck lorry", bess: "bess storage", platform: "" };

export interface ControlContext {
  place: Place;
  dashboards: readonly DashboardInfo[];
  /** A bare "last 24 hours" is about the dashboard, not about a preview. */
  rangeIsForDashboard: boolean;
}

export function readControl(prompt: string, ctx: ControlContext): ControlReading | null {
  const whole = readOne(prompt, ctx);
  if (whole) return whole;

  const parts = prompt.split(/\s*,\s*(?:and\s+|then\s+)?|\s+(?:and\s+then|and|then)\s+|\s+(?=(?:for|over|in)\s+the\s+(?:last|past)\b)/i).filter(Boolean);
  const [head, ...rest] = parts;
  if (!head || rest.length === 0) return null;
  const first = readOne(head, ctx);
  if (!first) return null;
  // "Last 24 hours and speed" is more likely one panel than two requests.
  if (first.kind !== "go") return first;
  let patch = first.patch;
  const notes = [...first.notes];
  for (const part of rest) {
    const place = movePlace(ctx.place, patch, ctx.dashboards);
    const read = readOne(part, { ...ctx, place, rangeIsForDashboard: true });
    if (read?.kind === "go") patch = { ...patch, ...read.patch };
    else if (Object.keys(first.patch).join() === "range") return null;
    else notes.push(`Not done: “${part}”. Send it as a message of its own.`);
  }
  return { kind: "go", patch, notes };
}

function readOne(prompt: string, ctx: ControlContext): ControlReading | null {
  return readRange(prompt, ctx) ?? readClear(prompt) ?? readDevice(prompt, ctx) ?? readNamed(prompt, ctx);
}

const go = (patch: Partial<Place>): ControlReading => ({ kind: "go", patch, notes: [] });

function readRange(prompt: string, { place, rangeIsForDashboard }: ControlContext): ControlReading | null {
  const explicit = prompt.search(WHOLE_DASHBOARD) >= 0;
  if (!explicit && !rangeIsForDashboard) return null;
  const words = prompt.replace(WHOLE_DASHBOARD, " ");
  const read = readChange(words, place.fleetId);
  const nothingElse = strip(read.rest, `${POLITE}|${VERBS}`) === "" && read.unknownCohort === undefined && readUnapplied(words, place.fleetId).length === 0;
  if (nothingElse && Object.keys(read.change).join() === "range" && read.change.range) return go({ range: read.change.range });
  if (explicit && !detectRange(words.toLowerCase()) && OTHER_TIME.test(words) && emptyWithout(words, new RegExp(`${OTHER_TIME.source}|\\b(last|past|previous|this)\\b`, "gi"))) {
    return { kind: "say", text: `The time range can be ${list(RANGES.map((r) => rangeLabel(r.key)))}.` };
  }
  return null;
}

function readClear(prompt: string): ControlReading | null {
  if (NO_FILTERS.test(prompt) && emptyWithout(prompt, NO_FILTERS)) return go({ region: null, deviceId: null });
  if (ALL_DEVICES.test(prompt) && emptyWithout(prompt, ALL_DEVICES)) return go({ deviceId: null });
  if (ALL_REGIONS.test(prompt) && emptyWithout(prompt, ALL_REGIONS)) return go({ region: null });
  return null;
}

function readDevice(prompt: string, { place }: ControlContext): ControlReading | null {
  const only = (part: string) => emptyWithout(prompt.replace(part, " "), /\b(trucks?|scooters?|vehicles?|bikes?)\b/gi);
  const id = namedDevice(prompt);
  const device = id ? getDevice(id.toUpperCase()) : undefined;
  if (id && device) return only(id) ? go(device.fleetId === place.fleetId ? { deviceId: device.id } : { fleetId: device.fleetId, deviceId: device.id }) : null;

  const numbered = DEVICE_NUMBER.exec(prompt);
  if (numbered?.[1] && only(numbered[0])) {
    const ending = `-${numbered[1].padStart(4, "0")}`;
    const found = devicesIn(place.fleetId).find((d) => d.id.endsWith(ending));
    return found ? go({ deviceId: found.id }) : { kind: "say", text: `This fleet has no device ${numbered[1]}.` };
  }
  const unknown = ID_SHAPED.exec(prompt)?.[0];
  return unknown && only(unknown) ? { kind: "say", text: `There is no device called ${unknown.toUpperCase()}.` } : null;
}

interface Candidate {
  type: "dashboard" | "project" | "region";
  name: string;
  /** Everything it can be called by. */
  words: string;
  go: Partial<Place>;
}

/** A dashboard, project, region or view, by name. */
function readNamed(prompt: string, { place, dashboards }: ControlContext): ControlReading | null {
  const text = plain(prompt);
  if (/\b(panels?|chart|graph)\b/.test(text)) return null;
  const goes = GO.test(text);
  const verb = goes || new RegExp(`\\b(${VERBS})\\b`).test(text);

  const viewName = strip(text, `${POLITE}|${VERBS}|layout|style|mode`);
  const view = DASH_VIEWS.find((v) => v === viewName);
  if (view) return go({ view });

  const type = /\bdashboards?\b/.test(text) ? "dashboard" : /\b(projects?|fleets?|tenants?)\b/.test(text) ? "project" : null;
  const narrows = NARROW.test(text);
  const regions = [...new Set(devicesIn(place.fleetId).map((d) => d.region))];
  const all: Candidate[] = [
    ...dashboards.map((d): Candidate => ({ type: "dashboard", name: d.name, words: plain(d.name), go: { dashboardId: d.id } })),
    ...FLEETS.map((f): Candidate => ({ type: "project", name: f.name, words: `${plain(f.name)} ${KIND_WORDS[f.kind]}`, go: { fleetId: f.id } })),
    ...regions.map((r): Candidate => ({ type: "region", name: r, words: plain(r), go: { region: r } })),
  ];

  // The full name first, with words like "fleet" still in it: "Fleet Overview".
  const typed = strip(text, `${POLITE}|${VERBS}`);
  const nameOf = (c: Candidate) => strip(c.name, `${POLITE}|${VERBS}`);
  const exact = all.filter((c) => nameOf(c) === typed || (c.type === type && nameOf(c) === strip(typed, TYPES)));
  // "Show battery health" and a bare "battery health" ask for a reading; a
  // project's or a region's full name can only be the place.
  const exactHit = exact.filter((c) => goes || type === c.type || (c.type === "region" ? verb || narrows : c.type === "project"));
  if (exactHit.length > 0) return pick(exactHit);

  const wanted = strip(typed, `${TYPES}|only|just|filter|narrow|limit|regions?|corridor|devices?|down|by|from`).split(" ").filter(Boolean);
  if (wanted.length === 0) return null;
  const allowed = all.filter((c) => (narrows ? c.type === "region" : type ? c.type === type && verb : goes));
  const hits = allowed.filter((c) => wanted.every((w) => c.words.split(" ").some((n) => n.startsWith(w.length > 3 ? w.replace(/s$/, "") : w))));
  if (hits.length > 0) return pick(hits);

  // Named as a dashboard or project, but there is none: say so, unless the
  // sentence turns out to be about a panel after all.
  if (!goes || !type || Object.keys(readChange(prompt, place.fleetId).change).length > 0) return null;
  const names = all.filter((c) => c.type === type).map((c) => c.name);
  return { kind: "say", text: `There is no ${type} called “${wanted.join(" ")}”. There are: ${list(names)}.` };
}

function pick(hits: readonly Candidate[]): ControlReading {
  const [first] = hits;
  if (first && hits.length === 1) return go(first.go);
  return { kind: "choose", question: "Which one do you mean?", options: hits.slice(0, 6).map((c) => ({ label: `${c.name} · ${c.type === "project" ? "fleet" : c.type}`, go: c.go })) };
}

/* ----------------------------------------------------------- deleting */

export type DeleteReading = { kind: "this" } | { kind: "named"; name: string; matches: PanelSpec[] } | { kind: "say"; text: string };

const DELETE = /^(?:(?:please|now|can you|could you)\s+)*(?:delete|remove|get rid of|trash)\b(.*)$/i;
const SETTING = /\b(group(ing|s|ed)?|split|cohorts?|filters?|limits?|thresholds?|title|unit)\b/;

/** Null when the sentence deletes no panel: "remove the grouping" changes one. */
export function readDelete(prompt: string, panels: readonly PanelSpec[]): DeleteReading | null {
  const said = DELETE.exec(prompt.trim())?.[1];
  if (said === undefined) return null;
  const target = said
    .replace(/[\s.!?]+$/, "")
    .replace(/\s+please$/i, "")
    .replace(/\s+from\s+(the|my|this)?\s*dashboard$/i, "")
    .trim();
  if (/^((it|this|that)( one)?|(the|this|that)?\s*(panel|chart|graph)|)$/i.test(target)) return { kind: "this" };
  if (/^(the |this |my )?(whole |entire )?dashboard$/i.test(target)) return { kind: "say", text: "I can't delete a dashboard. I can delete its panels, one at a time." };
  if (/^(all|every|both|everything)\b/i.test(target)) return { kind: "say", text: "I delete one panel at a time. Name the one to delete." };

  const name = target.replace(/^(the|my|this|that)\s+/i, "").replace(/\s+(panel|chart|graph)$/i, "").replace(/^["“”']+|["“”']+$/g, "");
  const wanted = plain(name);
  const exact = panels.filter((p) => plain(p.title) === wanted);
  if (exact.length === 0 && SETTING.test(wanted)) return null;
  return { kind: "named", name, matches: exact.length > 0 ? exact : panels.filter((p) => wanted !== "" && plain(p.title).includes(wanted)) };
}
