/**
 * Built-in panel providers, and the checks every panel request goes through.
 *
 * Recorded answers for known requests, then a local grammar. A model's answer
 * comes from elsewhere (model.ts) but becomes a panel here, through the same
 * draftToResult: it never returns UI or code, only a small draft that is
 * validated against the live catalog before anything renders. So the assistant
 * works with no key, no network and no quota.
 */

import { catalogEntries, fieldExists, makePanel, VIZ_TYPES, type PanelSpec, type VizType } from "../../dashboards/domain/panelSpec";
import { RANGES, type RangeKey } from "../../../shared/time";
import { ambiguousMatches, matchStrength, onlyFullMatch, rankFields, repairField, type Repair } from "./repair";
import { detectRange, readDetails, readIntent, readingWords, readUnapplied, splitReadings } from "../domain/request";
import { FIXTURES } from "./fixtures";
import { matchBytebeamPhrase } from "./bytebeamPhrases";
import { COHORTS, devicesIn, getFleet, type Cohort } from "../../../shared/catalog/fleet";
import { getField, getStream, sends } from "../../../shared/catalog/streams";
import type { CatalogEntry } from "../../dashboards/domain/panelSpec";

export interface ClarifyOption {
  label: string;
  stream: string;
  field: string;
}

export type ParseResult =
  | { kind: "panel"; spec: PanelSpec; repairs: Repair[]; source: ProviderName; range?: RangeKey }
  | {
      kind: "clarify";
      question: string;
      options: ClarifyOption[];
      source: ProviderName;
      /** What the request already settled. Choosing an option fills in the
       *  reading and keeps the rest (see answerClarification). */
      draft?: PanelDraft;
    }
  | { kind: "refuse"; reason: string; source: ProviderName };

/** "fallback" is built-in matching that stood in for a model that failed. */
export type ProviderName = "model" | "recorded" | "local" | "fallback";

export interface ParseContext {
  fleetId: string;
  range: RangeKey;
}

/** The raw draft shape the model is asked for — deliberately small. */
export interface PanelDraft {
  title?: string;
  viz?: string;
  stream?: string;
  field?: string;
  aggregation?: string;
  groupBy?: string | null;
  /** Pin to one rollout cohort (A–D). Anything else is dropped. */
  cohort?: string | null;
  range?: string;
  clarify?: { question: string; options: Array<{ label: string; stream: string; field: string }> };
}

const AGGREGATIONS = ["avg", "min", "max", "sum", "count", "last", "p95"] as const;
const GROUPINGS = ["fleet", "region", "model", "firmware", "cohort", "device"] as const;

function asViz(value: string | undefined, fallback: VizType): VizType {
  // The type Map replaced; a recorded or model answer may still name it.
  if (value === "geoScatter") return "map";
  return (VIZ_TYPES as readonly string[]).includes(value ?? "") ? (value as VizType) : fallback;
}

function asAggregation(value: string | undefined, fallback: PanelSpec["query"]["aggregation"]) {
  return (AGGREGATIONS as readonly string[]).includes(value ?? "")
    ? (value as PanelSpec["query"]["aggregation"])
    : fallback;
}

function asGroupBy(value: string | null | undefined): PanelSpec["query"]["groupBy"] {
  return (GROUPINGS as readonly string[]).includes(value ?? "") ? (value as PanelSpec["query"]["groupBy"]) : null;
}

/**
 * A model's cohort, snapped onto A–D — never trusted, never silently dropped.
 * "cohort b" is read as B and said so; "Z" is ignored and said so, because a
 * panel titled for cohort Z that quietly reads every cohort would be a lie.
 */
function readCohort(value: string | null | undefined): { cohort: Cohort | null; repair: Repair | null } {
  if (value === null || value === undefined || value.trim() === "") return { cohort: null, repair: null };
  if ((COHORTS as readonly string[]).includes(value)) return { cohort: value as Cohort, repair: null };
  const loose = /^(?:cohort\s*)?([a-d])$/i.exec(value.trim());
  if (loose) {
    const cohort = loose[1]!.toUpperCase() as Cohort;
    return { cohort, repair: { what: "cohort", from: value, to: cohort, note: `Read cohort “${value}” as cohort ${cohort}` } };
  }
  return {
    cohort: null,
    repair: { what: "cohort", from: value, to: "", note: `Ignored cohort “${value}”: rollout cohorts are A–D, so this panel reads every cohort` },
  };
}

function asRange(value: string | undefined): RangeKey | undefined {
  return RANGES.find((r) => r.key === value)?.key;
}

/**
 * Turn a draft into a validated spec. This is the only path by which any
 * provider's output becomes a panel, so every provider gets the same checks.
 */
export function draftToResult(draft: PanelDraft, prompt: string, source: ProviderName, entries: CatalogEntry[] = catalogEntries()): ParseResult {
  const { clarify: _asked, stream: _stream, field: _field, title: _title, ...settled } = draft;
  const inProject = (o: { stream: string; field: string }) => entries.some((e) => e.stream === o.stream && e.field === o.field);

  if (draft.clarify && draft.clarify.options.length > 1) {
    // Model output is never trusted structurally — an option naming a
    // stream/field pair that is not in the catalog must not reach the user as
    // something safe to click; choosing it would build a panel that can only
    // ever query an unknown field.
    const realOptions = draft.clarify.options.filter((o) => fieldExists(o.stream, o.field));
    // Nor may one this project never sends: it would build an empty panel.
    const validOptions = realOptions.filter(inProject);
    if (validOptions.length > 1) {
      return { kind: "clarify", question: draft.clarify.question, options: validOptions, source, draft: settled };
    }
    // Only one of the real readings exists here, so there is nothing to ask.
    if (realOptions.length > 1 && validOptions.length === 1) {
      const only = validOptions[0]!;
      return draftToResult({ ...settled, stream: only.stream, field: only.field, title: optionTitle(only) }, prompt, source, entries);
    }
    // Fewer than two real options survived — fall through to the ordinary
    // repair/ranking path below, which only ever offers catalog-backed guesses.
  }

  const stream = draft.stream ?? "";
  const field = draft.field ?? "";
  const outcome = repairField(stream, field);

  if (!outcome.ok) {
    const guesses = rankFields(`${stream} ${field} ${prompt}`, 3, entries);
    if (guesses.length > 0) {
      return {
        kind: "clarify",
        question: `I could not match “${field || prompt}” to a field. Did you mean one of these?`,
        options: guesses.map(toOption),
        source,
        draft: settled,
      };
    }
    return { kind: "refuse", reason: `No available reading matches “${prompt}”.`, source };
  }

  const matchedField = getField(outcome.stream, outcome.fieldKey);
  if (matchedField?.kind === "text") {
    // No viz in this app has a textual value to show — Series points and
    // SnapshotRow.value are both numbers (see query.worker.ts). Refusing here
    // means the ask bar says so, rather than creating a panel that can only
    // ever come back "Query failed".
    return {
      kind: "refuse",
      reason: `"${matchedField.label}" is text, not a number, so it can't be charted.`,
      source,
    };
  }

  const viz = asViz(draft.viz, "timeseries");
  const cohort = readCohort(draft.cohort);
  // A title that names a cohort the panel does not read would misdescribe it.
  const titleClaimsDroppedCohort = cohort.repair !== null && cohort.cohort === null && /cohort/i.test(draft.title ?? "");
  // A map places devices itself, so a coordinate is never the thing to colour.
  const coordinate = viz === "map" && outcome.stream === "gps" && (outcome.fieldKey === "lat" || outcome.fieldKey === "lon");
  const fieldKey = coordinate ? "hdop" : outcome.fieldKey;
  const spec = makePanel({
    title: (!titleClaimsDroppedCohort && draft.title?.slice(0, 80)) || defaultTitle(outcome.stream, fieldKey),
    viz,
    stream: outcome.stream,
    field: fieldKey,
    map: viz === "map" ? { colorBy: outcome.stream === "gps" ? "health" : "value" } : undefined,
    aggregation: asAggregation(draft.aggregation, viz === "stat" || viz === "gauge" ? "last" : "avg"),
    groupBy: asGroupBy(draft.groupBy),
    cohort: cohort.cohort,
    layout: { w: viz === "stat" || viz === "gauge" ? 3 : 6, h: viz === "stat" || viz === "gauge" ? 6 : 7 },
    createdBy: "ai",
    prompt,
  });

  const repairs = cohort.repair ? [...outcome.repairs, cohort.repair] : [...outcome.repairs];
  if (matchedField && !inProject({ stream: outcome.stream, field: outcome.fieldKey })) {
    repairs.push({
      what: "unavailable",
      from: matchedField.label,
      to: "",
      note: `This project doesn't send “${matchedField.label}”, so the panel will be empty here`,
    });
  }
  return { kind: "panel", spec, repairs, source, range: asRange(draft.range) };
}

export function toOption(entry: CatalogEntry): ClarifyOption {
  return { label: `${entry.label} (${entry.stream})`, stream: entry.stream, field: entry.field };
}

/** "Motor temperature (motor)" → "Motor temperature". */
function optionTitle(option: ClarifyOption): string {
  return option.label.replace(/\s*\([^)]*\)$/, "");
}

function defaultTitle(stream: string, field: string): string {
  const entry = rankFields(`${stream} ${field}`, 1)[0];
  return entry?.label ?? `${stream}.${field}`;
}

/* ------------------------------------------------------------- providers */

export interface NlPanelProvider {
  name: ProviderName;
  available: () => boolean;
  parse: (prompt: string, context: ParseContext, signal?: AbortSignal) => Promise<ParseResult | null>;
}

/** Recorded responses for a known prompt set, so a demo cannot fail live. */
export const recordedProvider: NlPanelProvider = {
  name: "recorded",
  available: () => true,
  parse: async (prompt, context) => {
    const needle = prompt.toLowerCase().trim();
    const entries = entriesForProject(context.fleetId);
    // A broad fixture ("temperature") must not swallow a specific Bytebeam
    // phrase ("reefer cargo temperature") — the local grammar knows those. Nor
    // a map, nor a request that names one temperature ("motor temperature").
    if (matchBytebeamPhrase(needle) || mapDraft(needle, entries)) return null;
    const words = readingWords(needle, context.fleetId);
    const hit = FIXTURES.find((f) => f.match.every((token) => `${needle} ${words}`.includes(token)));
    if (!hit) return null;
    const { draft } = hit;
    if (draft.clarify && confidentReading(needle, context.fleetId, entries)) return null;
    // A saved answer for another kind of fleet: the local grammar can look for
    // this project's own reading of the same name.
    if (draft.stream && draft.field && fieldExists(draft.stream, draft.field) && !entries.some((e) => e.stream === draft.stream && e.field === draft.field)) return null;
    return draftToResult(withDetails(draft, needle), prompt, "recorded", entries);
  },
};

/**
 * Local grammar. Not a model — a keyword matcher over the same catalog, with
 * the same validation and the same clarification behaviour. It exists so the
 * feature degrades into something honest rather than into an error.
 */
export const localProvider: NlPanelProvider = {
  name: "local",
  available: () => true,
  parse: async (prompt, context) => {
    const text = prompt.toLowerCase();
    const entries = entriesForProject(context.fleetId);

    // Asking where something is means a map, whatever else the words match.
    const map = mapDraft(text, entries);
    if (map) return draftToResult({ ...map, range: detectRange(text) }, prompt, "local", entries);

    // Bytebeam's own vocabulary first: "OTA success for cohort B" names no
    // catalog field, so word overlap alone would guess wrong.
    const phrase = matchBytebeamPhrase(text);
    if (phrase) return draftToResult(withDetails(phrase, text), prompt, "local", entries);

    const details = readDetails(text);
    const viz: VizType =
      details.viz ??
      (details.listsDevices
        ? "table"
        : /\bcompare\b/.test(text) || (details.groupBy && details.groupBy !== "cohort" && details.groupBy !== "device")
          ? "bar"
          : /\bstate\b(?! of)|\bmode\b/.test(text)
            ? "stateTimeline"
            : details.wantsNow
              ? "stat"
              : "timeseries");
    const draft: PanelDraft = {
      viz,
      aggregation: details.aggregation ?? (/\bcount\b|\bhow many\b/.test(text) ? "count" : "avg"),
      groupBy: details.groupBy ?? null,
      cohort: details.cohort ?? null,
      range: details.range,
    };

    const words = readingWords(text, context.fleetId);
    const best = confidentReading(text, context.fleetId, entries);
    if (best) {
      return draftToResult({ ...draft, stream: best.stream, field: best.field, title: withCohort(best.label, details.cohort) }, prompt, "local", entries);
    }

    // Not sure enough to build anything. Close matches make a question; no
    // match at all is said plainly, because the best of a bad list is how
    // "hello" once became a chart of longitude.
    const close = words ? ambiguousMatches(words, 12, entries) : [];
    const options = close.length > 1 ? close : words ? rankFields(words, 3, entries).filter((e) => matchStrength(e, words) !== "none") : [];
    if (options.length > 1) {
      return {
        kind: "clarify",
        question: "That could be a few different fields. Which one did you mean?",
        options: options.map(toOption),
        source: "local",
        draft,
      };
    }
    return { kind: "refuse", reason: `I couldn't match “${prompt}” to a reading. ${howToAsk(entries)}`, source: "local" };
  },
};

/** The one reading a request names, or null when it is unclear or absent. */
export function confidentReading(prompt: string, fleetId: string, entries: CatalogEntry[]): CatalogEntry | null {
  const words = readingWords(prompt, fleetId);
  if (!words) return null;
  const { aggregation } = readDetails(prompt);
  const named = onlyFullMatch(words, entries, aggregation === "max" || aggregation === "min" ? aggregation : undefined);
  if (named) return named;
  const best = rankFields(words, 1, entries)[0];
  if (!best || matchStrength(best, words) !== "strong") return null;
  return ambiguousMatches(words, 12, entries).length > 1 ? null : best;
}

const withCohort = (title: string, cohort: string | null | undefined) =>
  cohort && !/cohort/i.test(title) && (COHORTS as readonly string[]).includes(cohort) ? `${title} · cohort ${cohort}` : title;

/**
 * A ready-made draft with the request's own details on top. Saved answers and
 * phrases match on a couple of words, so without this "average battery
 * temperature by region" came back as the maximum, ungrouped.
 */
function withDetails(draft: PanelDraft, text: string): PanelDraft {
  const details = readDetails(text);
  // A platform-computed count has no devices to list.
  const lists = details.listsDevices && !getStream(draft.stream ?? "")?.derived;
  const cohort = details.cohort ?? draft.cohort;
  return {
    ...draft,
    viz: details.viz ?? (lists ? "table" : details.wantsNow && draft.viz === "timeseries" ? "stat" : draft.viz),
    aggregation: details.aggregation ?? draft.aggregation,
    groupBy: details.groupBy ?? draft.groupBy,
    cohort,
    range: details.range ?? draft.range,
    title: draft.title && withCohort(draft.title, cohort),
  };
}

/** An example the selected project can answer. */
function howToAsk(entries: CatalogEntry[]): string {
  const known = ["cell_temp_max_c", "speed_kmph", "messages_per_sec"];
  const example = known.map((field) => entries.find((e) => e.field === field)?.label).find(Boolean) ?? "Speed";
  return `Name a reading, with a grouping or time range if you like: “${example} by model for the last 24 hours”.`;
}

const PROJECT_ENTRIES = new Map<string, CatalogEntry[]>();

/**
 * The catalog as one project sees it: only fields some device in the project
 * actually sends. "Pack voltage" on a scooter project means the scooter BMS,
 * not the electric trucks' traction pack or a storage rack — offering those
 * would be a clarifying question nobody on that project needs to answer. An
 * unknown project falls back to the whole catalog.
 */
export function entriesForProject(fleetId: string): CatalogEntry[] {
  const cached = PROJECT_ENTRIES.get(fleetId);
  if (cached) return cached;
  const devices = devicesIn(fleetId);
  const all = catalogEntries();
  const entries =
    devices.length === 0
      ? all
      : all.filter((e) => {
          const stream = getStream(e.stream);
          const field = getField(e.stream, e.field);
          return stream !== undefined && devices.some((d) => sends(d, stream, field));
        });
  // Only known projects are cached: the id can come from a URL, and an
  // unknown one would otherwise add a full-catalog entry per typo.
  if (getFleet(fleetId)) PROJECT_ENTRIES.set(fleetId, entries);
  return entries;
}

/** Readings a map can be coloured by, in the words people use. Each keyword
 *  lists candidates; the first this project actually sends wins. */
const MAP_READINGS: ReadonlyArray<{ match: RegExp; fields: ReadonlyArray<readonly [string, string]> }> = [
  { match: /\btemp(erature)?\b/, fields: [["battery", "cell_temp_max_c"], ["ev_powertrain", "pack_temp_max_c"], ["j1939_engine", "coolant_temp_c"]] },
  { match: /\bspeed\b|\bfast\b/, fields: [["haul_trip", "speed_kmph"], ["vehicle", "speed_kmph"]] },
  { match: /\bbattery\b|\bcharge\b|\bsoc\b/, fields: [["battery", "soc_pct"], ["ev_powertrain", "pack_soc_pct"]] },
  { match: /\bfuel\b/, fields: [["j1939_engine", "fuel_level_pct"]] },
];

/** "map of trucks", "where are my scooters", "battery charge on a map". */
function mapDraft(text: string, entries: CatalogEntry[]): PanelDraft | null {
  if (!/\bmap\b|\bwhere (are|is)\b|\b(locations?|positions?) of\b/.test(text)) return null;
  const wanted = MAP_READINGS.find((r) => r.match.test(text));
  const found = wanted?.fields.find(([stream, field]) => entries.some((e) => e.stream === stream && e.field === field));
  const [stream, field] = found ?? ["gps", "hdop"];
  const label = entries.find((e) => e.stream === stream && e.field === field)?.label;
  return { viz: "map", stream, field, title: found && label ? `${label} map` : "Vehicle map" };
}

/** The reading half a sentence names, for telling two readings from one. */
function readingOf(part: string, fleetId: string, entries: CatalogEntry[]): CatalogEntry | null {
  const phrase = matchBytebeamPhrase(part);
  const saved = phrase ?? FIXTURES.find((f) => !f.draft.clarify && f.match.every((token) => part.includes(token)))?.draft;
  const known = saved && catalogEntries().find((e) => e.stream === saved.stream && e.field === saved.field);
  return known && (phrase || entries.some((e) => e.stream === known.stream && e.field === known.field)) ? known : confidentReading(part, fleetId, entries);
}

/**
 * What can be settled before any provider or model runs, so the answer is the same with
 * a model or without: text that is not about a new panel, and two readings in
 * one request, since a panel draws one.
 */
export function beforeProviders(prompt: string, context: ParseContext): ParseResult | null {
  const entries = entriesForProject(context.fleetId);
  const intent = readIntent(prompt);
  if (intent === "edit") {
    return { kind: "refuse", reason: "I can add panels, but I can't change or delete them yet. Use the buttons on the panel itself.", source: "local" };
  }
  if (intent === "chat") return { kind: "refuse", reason: `I add a panel from your description. ${howToAsk(entries)}`, source: "local" };

  const readings = (splitReadings(prompt) ?? []).map((part) => readingOf(part, context.fleetId, entries)).filter((e) => e !== null);
  const distinct = readings.filter((e, i) => readings.findIndex((o) => o.stream === e.stream && o.field === e.field) === i);
  if (distinct.length < 2) return null;
  const { viz, aggregation, groupBy, cohort, range } = readDetails(prompt);
  return {
    kind: "clarify",
    question: "One panel shows one reading. Which should I add first?",
    options: distinct.slice(0, 4).map(toOption),
    source: "local",
    draft: { viz, aggregation, groupBy, cohort, range },
  };
}

/** Adds a note for each part of the request the panel does not honour. Applied
 *  to every provider's panel, a model's included. */
export function withUnapplied(result: ParseResult, prompt: string, context: ParseContext): ParseResult {
  if (result.kind !== "panel") return result;
  const notes = readUnapplied(prompt, context.fleetId).map(
    (u): Repair => ({ what: "unapplied", from: u.part, to: "", note: `Not applied: “${u.part}”. ${u.reason}` }),
  );
  return notes.length > 0 ? { ...result, repairs: [...result.repairs, ...notes] } : result;
}

/**
 * The panel for a clarifying question's answer: the reading chosen, plus
 * everything the request had already said. Details the provider left out are
 * read from the request itself.
 */
export function answerClarification(asked: Extract<ParseResult, { kind: "clarify" }>, option: ClarifyOption, prompt: string, context: ParseContext): ParseResult {
  const draft = withDetails({ viz: "timeseries", aggregation: undefined, ...withoutUndefined(asked.draft ?? {}), title: optionTitle(option), stream: option.stream, field: option.field }, prompt);
  return withUnapplied(draftToResult(draft, prompt, asked.source, entriesForProject(context.fleetId)), prompt, context);
}

function withoutUndefined(draft: PanelDraft): PanelDraft {
  return Object.fromEntries(Object.entries(draft).filter(([, value]) => value !== undefined));
}

/** Try each provider in order; the first usable answer wins. */
export async function parsePrompt(
  prompt: string,
  context: ParseContext,
  signal?: AbortSignal,
): Promise<ParseResult> {
  const early = beforeProviders(prompt, context);
  if (early) return early;
  for (const provider of [recordedProvider, localProvider]) {
    if (!provider.available()) continue;
    const result = await provider.parse(prompt, context, signal);
    if (result) return withUnapplied(result, prompt, context);
  }
  return { kind: "refuse", reason: "Sorry, I couldn't understand that request.", source: "local" };
}
