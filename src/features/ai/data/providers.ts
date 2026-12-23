/**
 * Natural-language panel providers.
 *
 * One interface, several implementations, chosen at runtime by what is
 * available. The model never returns UI or code — it returns a PanelSpec draft
 * that is validated against the live catalog before anything renders.
 *
 * Fallback order: the serverless proxy (key hidden, rate-limited), then
 * recorded fixtures, then the local grammar. The demo therefore works with no
 * key, no network and no quota, which matters more for an interview than any
 * single clever path.
 */

import { catalogEntries, fieldExists, makePanel, VIZ_TYPES, type PanelSpec, type VizType } from "../../dashboards/domain/panelSpec";
import { RANGES, type RangeKey } from "../../../shared/time";
import { ambiguousMatches, rankFields, repairField, type Repair } from "./repair";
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
  | { kind: "clarify"; question: string; options: ClarifyOption[]; source: ProviderName }
  | { kind: "refuse"; reason: string; source: ProviderName };

export type ProviderName = "model" | "recorded" | "local";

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
export function draftToResult(draft: PanelDraft, prompt: string, source: ProviderName): ParseResult {
  if (draft.clarify && draft.clarify.options.length > 1) {
    // Model output is never trusted structurally — an option naming a
    // stream/field pair that is not in the catalog must not reach the user as
    // something safe to click; choosing it would build a panel that can only
    // ever query an unknown field.
    const validOptions = draft.clarify.options.filter((o) => fieldExists(o.stream, o.field));
    if (validOptions.length > 1) {
      return { kind: "clarify", question: draft.clarify.question, options: validOptions, source };
    }
    // Fewer than two real options survived — fall through to the ordinary
    // repair/ranking path below, which only ever offers catalog-backed guesses.
  }

  const stream = draft.stream ?? "";
  const field = draft.field ?? "";
  const outcome = repairField(stream, field);

  if (!outcome.ok) {
    const guesses = rankFields(`${stream} ${field} ${prompt}`, 3);
    if (guesses.length > 0) {
      return {
        kind: "clarify",
        question: `I could not match “${field || prompt}” to a field. Did you mean one of these?`,
        options: guesses.map(toOption),
        source,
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

  const repairs = cohort.repair ? [...outcome.repairs, cohort.repair] : outcome.repairs;
  return { kind: "panel", spec, repairs, source, range: asRange(draft.range) };
}

function toOption(entry: CatalogEntry): ClarifyOption {
  return { label: `${entry.label} (${entry.stream})`, stream: entry.stream, field: entry.field };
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

/** The serverless proxy. The key lives in its environment, never in the bundle. */
export const modelProvider: NlPanelProvider = {
  name: "model",
  available: () => true,
  parse: async (prompt, context, signal) => {
    try {
      const response = await fetch("/api/nl-panel", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ prompt, context }),
        signal,
      });
      if (!response.ok) return null;
      const draft = (await response.json()) as PanelDraft;
      return draftToResult(draft, prompt, "model");
    } catch {
      return null;
    }
  },
};

/** Recorded responses for a known prompt set, so a demo cannot fail live. */
export const recordedProvider: NlPanelProvider = {
  name: "recorded",
  available: () => true,
  parse: async (prompt) => {
    const needle = prompt.toLowerCase().trim();
    // A broad fixture ("temperature") must not swallow a specific Bytebeam
    // phrase ("reefer cargo temperature") — the local grammar knows those.
    if (matchBytebeamPhrase(needle)) return null;
    const hit = FIXTURES.find((f) => f.match.every((token) => needle.includes(token)));
    return hit ? draftToResult(hit.draft, prompt, "recorded") : null;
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
    if (map) return draftToResult({ ...map, range: detectRange(text) }, prompt, "local");

    // Bytebeam's own vocabulary first: "OTA success for cohort B" names no
    // catalog field, so word overlap alone would guess wrong.
    const phrase = matchBytebeamPhrase(text);
    if (phrase) return draftToResult({ ...phrase, range: phrase.range ?? detectRange(text) }, prompt, "local");

    const ambiguous = ambiguousMatches(stripIntent(text), 12, entries);
    if (ambiguous.length > 1) {
      return {
        kind: "clarify",
        question: "That could be a few different fields. Which one did you mean?",
        options: ambiguous.map(toOption),
        source: "local",
      };
    }

    const best = rankFields(stripIntent(text), 1, entries)[0];
    if (!best) return { kind: "refuse", reason: `No available reading matches “${prompt}”.`, source: "local" };

    const viz: VizType = /\btable\b|\blist\b/.test(text)
      ? "table"
      : /\bbar\b|\bcompare\b|\bby (model|region|firmware|fleet)\b/.test(text)
        ? "bar"
        : /\bgauge\b|\bdial\b/.test(text)
          ? "gauge"
          : /\bdistribution\b|\bhistogram\b|\bspread\b/.test(text)
            ? "histogram"
            : /\bstate\b|\btimeline\b|\bmode\b/.test(text)
              ? "stateTimeline"
              : /\bcurrent\b|\blatest\b|\bright now\b|\bsingle\b|\bstat\b/.test(text)
                ? "stat"
                : "timeseries";

    const groupBy = /\bby model\b/.test(text)
      ? "model"
      : /\bby region\b/.test(text)
        ? "region"
        : /\bby firmware\b/.test(text)
          ? "firmware"
          : /\bby fleet\b/.test(text)
            ? "fleet"
            : /\bby cohort\b/.test(text)
              ? "cohort"
              : null;

    const aggregation = /\bmax(imum)?\b|\bhottest\b|\bpeak\b/.test(text)
      ? "max"
      : /\bmin(imum)?\b|\blowest\b/.test(text)
        ? "min"
        : /\btotal\b|\bsum\b/.test(text)
          ? "sum"
          : /\bcount\b|\bhow many\b/.test(text)
            ? "count"
            : "avg";

    return draftToResult(
      {
        viz,
        stream: best.stream,
        field: best.field,
        aggregation,
        groupBy,
        range: detectRange(text),
        title: best.label,
      },
      prompt,
      "local",
    );
  },
};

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

/** Words that describe the request rather than the data, removed before matching. */
/** Readings a map can be coloured by, in the words people use. Each keyword
 *  lists candidates; the first this project actually sends wins. */
const MAP_READINGS: ReadonlyArray<{ match: RegExp; fields: ReadonlyArray<readonly [string, string]> }> = [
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

function stripIntent(text: string): string {
  return text
    .replace(/\b(show|me|the|a|an|of|for|over|in|on|last|past|chart|graph|panel|please|add|create|plot)\b/g, " ")
    .replace(/\b\d+\s*(m|min|mins|minutes|h|hr|hrs|hours|d|days|w|weeks)\b/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function detectRange(text: string): RangeKey | undefined {
  if (/\b(15|fifteen)\s*(m|min)/.test(text)) return "15m";
  if (/\b(1|one)\s*(h|hour)|\b(last|past) hour\b/.test(text)) return "1h";
  if (/\b(6|six)\s*(h|hour)/.test(text)) return "6h";
  if (/\b(24|twenty.?four)\s*(h|hour)|\bday\b|\btoday\b/.test(text)) return "24h";
  if (/\b(7|seven)\s*(d|day)|\bweek\b/.test(text)) return "7d";
  return undefined;
}

/** Try each provider in order; the first usable answer wins. */
export async function parsePrompt(
  prompt: string,
  context: ParseContext,
  signal?: AbortSignal,
): Promise<ParseResult> {
  for (const provider of [modelProvider, recordedProvider, localProvider]) {
    if (!provider.available()) continue;
    const result = await provider.parse(prompt, context, signal);
    if (result) return result;
  }
  return { kind: "refuse", reason: "Sorry, I couldn't understand that request.", source: "local" };
}
