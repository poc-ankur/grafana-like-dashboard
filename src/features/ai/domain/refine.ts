/**
 * Follow-ups: "make it a bar chart", "by region", "call it Pack heat".
 *
 * A follow-up changes only what it names. Reading the change, applying it and
 * describing it are separate pure steps, so what the chat says changed is
 * worked out from the two panels, never from what was asked for.
 */

import { makePanel, type PanelLayout, type PanelSpec } from "../../dashboards/domain/panelSpec";
import { COHORTS, type Cohort } from "../../../shared/catalog/fleet";
import { getField } from "../../../shared/catalog/streams";
import { VIZ_LABELS, type VizId } from "../../../shared/charts/vizIds";
import { AGGREGATION_LABELS } from "../../../shared/query/labels";
import { RANGES, type RangeKey } from "../../../shared/time";
import { readDetails, readingWords, type RequestDetails } from "./request";

export interface PanelChange {
  viz?: VizId;
  aggregation?: RequestDetails["aggregation"];
  /** null takes the grouping away. */
  groupBy?: PanelSpec["query"]["groupBy"];
  /** null goes back to every cohort. */
  cohort?: Cohort | null;
  range?: RangeKey;
  title?: string;
  /** Another reading to show, already matched to the catalog by the caller. */
  reading?: { stream: string; field: string };
}

export interface ReadChange {
  change: PanelChange;
  /** Words that are none of the above: another reading's name, or something
   *  that cannot be done ("red"). The caller decides which. */
  rest: string;
  /** A cohort that does not exist, as written. */
  unknownCohort?: string;
}

const TITLE = /\b(?:call|name|title|rename)\s+(?:it|this|that|(?:the\s+)?panel)\s*(?:to\s+|as\s+)?["“”']?(.+?)["“”'.]?\s*$/i;
const UNGROUP = /\b(?:no|without|remove|drop|clear)\s+(?:the\s+|any\s+)?(?:grouping|groups?|split)\b|\bungroup(?:ed)?\b/g;
const EVERY_COHORT = /\b(?:all|every|any)\s+cohorts?\b/g;
/** Shorter than the names a new request uses: after "make it a…", "line" can
 *  only be a chart. */
const SHORT_VIZ: ReadonlyArray<readonly [RegExp, VizId]> = [
  [/\blines?\b/g, "timeseries"],
  [/\b(?:single )?(?:number|stat)\b/g, "stat"],
  [/\bmap\b/g, "map"],
];
const FOLLOW_UP_WORDS =
  /\b(change|turn|into|switch|convert|split|group|sort|set|update|edit|instead|use|using|same|but|swap|just|also|ok|okay|then|yes|no|can|could|would|you|them|those|type|about|remove|drop|clear|grouped|broken|down|only|like|have|try|please|view|both)\b/g;

export function readChange(prompt: string, fleetId: string): ReadChange {
  const title = TITLE.exec(prompt)?.[1]?.trim();
  // A new name may contain any word at all ("Max heat by region"), so nothing
  // else is read from it.
  if (title) return { change: { title: title.slice(0, 80) }, rest: "" };

  const text = prompt.toLowerCase();
  const details = readDetails(text);
  const change: PanelChange = {};
  let rest = text.replace(UNGROUP, " ").replace(EVERY_COHORT, " ");

  const short = SHORT_VIZ.find(([re]) => new RegExp(re.source).test(text))?.[1];
  const viz = details.viz ?? short ?? (details.wantsNow ? "stat" : undefined);
  if (viz) change.viz = viz;
  for (const [re] of SHORT_VIZ) rest = rest.replace(re, " ");

  if (details.aggregation) change.aggregation = details.aggregation;
  if (new RegExp(UNGROUP.source).test(text)) change.groupBy = null;
  else if (details.groupBy) change.groupBy = details.groupBy;
  if (details.range) change.range = details.range;

  const known = (COHORTS as readonly string[]).includes(details.cohort ?? "");
  if (new RegExp(EVERY_COHORT.source).test(text)) change.cohort = null;
  else if (details.cohort && known) change.cohort = details.cohort as Cohort;

  return {
    change,
    rest: readingWords(rest, fleetId).replace(FOLLOW_UP_WORDS, " ").replace(/\s+/g, " ").trim(),
    unknownCohort: details.cohort && !known ? details.cohort : undefined,
  };
}

/** The size a panel starts at: a single figure needs a tile, a chart needs room. */
export function startingSize(viz: VizId): Pick<PanelLayout, "w" | "h"> {
  return viz === "stat" || viz === "gauge" ? { w: 3, h: 6 } : { w: 6, h: 7 };
}

const COHORT_SUFFIX = / · cohort [A-D]$/;

function nextTitle(base: PanelSpec, change: PanelChange, cohort: PanelSpec["query"]["cohort"]): string {
  if (change.title) return change.title;
  const name = change.reading
    ? (getField(change.reading.stream, change.reading.field)?.label ?? base.title)
    : base.title.replace(change.cohort === undefined ? /$^/ : COHORT_SUFFIX, "");
  const suffix = cohort && (change.reading || change.cohort) && !/cohort/i.test(name) ? ` · cohort ${cohort}` : "";
  return `${name.slice(0, 80 - suffix.length)}${suffix}`;
}

/**
 * The panel with a change applied, under a new id: the caller decides whether
 * it becomes a new panel or replaces `base`. `saved` keeps the places a panel on
 * the dashboard already has; an unsaved one is resized to suit its chart.
 */
export function applyChange(base: PanelSpec, change: PanelChange, prompt: string, saved: boolean): PanelSpec {
  const { query } = base;
  const stream = change.reading?.stream ?? query.stream;
  const field = change.reading?.field ?? query.field;
  const viz = change.viz ?? base.viz;
  const cohort = change.cohort === undefined ? query.cohort : change.cohort;
  const build = (aggregation: PanelSpec["query"]["aggregation"], s: string, f: string) =>
    makePanel({
      title: nextTitle(base, change, cohort),
      viz,
      stream: s,
      field: f,
      extraFields: change.reading ? [] : query.extraFields,
      aggregation,
      groupBy: change.groupBy === undefined ? query.groupBy : change.groupBy,
      cohort,
      layout: startingSize(viz),
    });
  const next = build(change.aggregation ?? query.aggregation, stream, field);

  // Rounding follows the reading and aggregation, unless someone chose it.
  const untouched = base.options.decimals === build(query.aggregation, query.stream, query.field).options.decimals;
  const prompts = base.meta.prompt ? `${base.meta.prompt} → ${prompt}` : prompt;
  return {
    ...next,
    query: { ...next.query, scope: query.scope },
    // Limits, unit and map settings belong to the reading they were set for.
    options: change.reading ? next.options : { ...base.options, decimals: untouched ? next.options.decimals : base.options.decimals },
    layouts: saved ? base.layouts : next.layouts,
    // A panel made by hand stays "made by hand" when the assistant adjusts it.
    meta: base.meta.createdBy === "ai" ? { ...base.meta, prompt: prompts } : base.meta,
  };
}

const capital = (text: string) => text.charAt(0).toUpperCase() + text.slice(1);
const readingLabel = (spec: PanelSpec) => getField(spec.query.stream, spec.query.field)?.label ?? spec.query.field;

/** What differs between two versions of a panel, in words. Empty when nothing does. */
export function describeChanges(before: PanelSpec, after: PanelSpec): string[] {
  const out: string[] = [];
  const swap = (from: string, to: string) => out.push(`${from} → ${to}`);
  if (before.viz !== after.viz) swap(VIZ_LABELS[before.viz], VIZ_LABELS[after.viz]);
  if (before.query.stream !== after.query.stream || before.query.field !== after.query.field) swap(readingLabel(before), readingLabel(after));
  if (before.query.aggregation !== after.query.aggregation) {
    swap(capital(AGGREGATION_LABELS[before.query.aggregation]), capital(AGGREGATION_LABELS[after.query.aggregation]));
  }
  if ((before.query.groupBy ?? null) !== (after.query.groupBy ?? null)) {
    out.push(after.query.groupBy ? `Grouped by ${after.query.groupBy}` : "No grouping");
  }
  if ((before.query.cohort ?? null) !== (after.query.cohort ?? null)) out.push(after.query.cohort ? `Cohort ${after.query.cohort} only` : "Every cohort");
  if (before.title !== after.title) out.push(`Title: ${after.title}`);
  return out;
}

export const rangeLabel = (range: RangeKey): string => (RANGES.find((r) => r.key === range)?.label ?? range).toLowerCase();

/** One-tap follow-ups for a preview: only ones that would change something. */
export function followUpIdeas(spec: PanelSpec, range: RangeKey, fleetId: string): string[] {
  const oneFigure = spec.viz === "stat" || spec.viz === "gauge" || spec.viz === "map";
  const ideas = [
    ...(oneFigure ? ["Line chart"] : spec.query.groupBy ? ["No grouping"] : ["By model", "By region"]),
    "Bar chart",
    "Maximum",
    "Average",
    ...(range === "24h" ? ["Last 7 days"] : ["Last 24 hours"]),
    "Single number",
  ];
  return ideas
    .filter((idea) => {
      const { change } = readChange(idea, fleetId);
      return (change.range !== undefined && change.range !== range) || describeChanges(spec, applyChange(spec, change, idea, false)).length > 0;
    })
    .slice(0, 4);
}
