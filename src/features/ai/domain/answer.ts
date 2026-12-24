/**
 * Answers: which data a question needs, and what to say about it.
 *
 * Every figure comes from the query result by way of computeStats or a plain
 * count, never from a model. An answer keeps its question and the moment it was
 * asked, not the readings, so the same words are worked out again when an old
 * conversation is opened (see `asOf` in shared/query/types.ts).
 */

import { effectiveThresholds, makePanel, unitFor, type PanelSpec } from "../../dashboards/domain/panelSpec";
import { computeStats, type PanelStats } from "../../../shared/analytics/stats";
import { narrateLocally } from "../../../shared/analytics/narrate";
import type { Threshold } from "../../../shared/analytics/types";
import { devicesIn, getFleet, type HealthClass } from "../../../shared/catalog/fleet";
import { getField, getStream, sends } from "../../../shared/catalog/streams";
import { SNAPSHOT_VIZ_IDS } from "../../../shared/charts/vizIds";
import { AGGREGATION_LABELS, LEVEL_LABELS } from "../../../shared/query/labels";
import type { EmptyReason, QueryRequest, QueryResult, SnapshotRow } from "../../../shared/query/types";
import { clockHM, formatValue, resolveRange, type RangeKey } from "../../../shared/time";
import type { Ask } from "./question";
import { rangeLabel } from "./refine";

export interface AnswerPlace {
  fleetId: string;
  region: string | null;
  deviceId: string | null;
  range: RangeKey;
}

export interface AskedOf {
  ask: Ask;
  /** The reading asked about, as the panel that would show it. Null for
   *  questions about the devices themselves. */
  spec: PanelSpec | null;
  place: AnswerPlace;
  /** When it was asked, epoch ms: the end of the window. */
  asOf: number;
}

/** Every device, so a count is a count and not a sample. */
const EVERY_DEVICE = 5000;
const TOP = 5;

const fieldOf = (spec: PanelSpec) => getField(spec.query.stream, spec.query.field);
const derived = (spec: PanelSpec) => getStream(spec.query.stream)?.derived === true;
/** A 0/1 value per device ("low battery alert"): counted, never averaged. */
export const isFlag = (spec: PanelSpec): boolean => {
  const field = fieldOf(spec);
  return field?.integer === true && field.max === 1 && field.unit === "devices" && !derived(spec);
};
const isStates = (spec: PanelSpec) => fieldOf(spec)?.kind === "enum";

/** One row per device, or a line over time. */
export function readsDevices({ ask, spec }: Pick<AskedOf, "ask" | "spec">): boolean {
  if (!spec || ask === "silent" || ask === "health" || isStates(spec)) return true;
  if (derived(spec)) return false;
  if (ask === "summary") return spec.viz === "map" || (SNAPSHOT_VIZ_IDS as readonly string[]).includes(spec.viz);
  return ask === "over" || ask === "highest" || ask === "lowest" || (isFlag(spec) && ask === "level" && !spec.query.groupBy);
}

/** The panel "Show as panel" would preview, which is also what is asked for. */
export function panelForAnswer(ask: Ask, spec: PanelSpec, groupBy: PanelSpec["query"]["groupBy"]): PanelSpec {
  const devices = !derived(spec) && (ask === "over" || ask === "highest" || ask === "lowest");
  const limited = effectiveThresholds(spec).length > 0;
  // An average can stay under a limit that a device has crossed, so "why" and
  // "when" follow the highest device wherever there is a limit to cross.
  const aggregation = ask === "why" && limited && !isFlag(spec) ? "max" : spec.query.aggregation === "last" ? "avg" : spec.query.aggregation;
  return makePanel({
    title: spec.title,
    viz: devices ? "table" : ask === "why" || spec.viz === "table" ? "timeseries" : spec.viz,
    stream: spec.query.stream,
    field: spec.query.field,
    aggregation,
    groupBy: devices ? null : (groupBy ?? spec.query.groupBy ?? (ask === "why" ? "model" : null)),
    cohort: spec.query.cohort,
    layout: { w: 6, h: 7 },
    createdBy: "ai",
    prompt: spec.meta.prompt ?? undefined,
  });
}

/** What "how many are offline" would show as a panel, where there is one. */
export function offlinePanel(fleetId: string): PanelSpec | null {
  const stream = getStream("connectivity");
  const field = getField("connectivity", "devices_offline");
  if (!stream || !field || !devicesIn(fleetId).some((d) => sends(d, stream, field))) return null;
  return makePanel({ title: "Devices offline", viz: "timeseries", stream: "connectivity", field: "devices_offline", aggregation: "sum", createdBy: "ai" });
}

export function answerRequest({ ask, spec, place, asOf }: AskedOf): QueryRequest {
  const scope = { fleetId: place.fleetId, region: place.region ?? undefined, deviceId: place.deviceId ?? undefined, ...resolveRange(place.range, asOf), asOf };
  // The heartbeat every device of every project sends.
  if (!spec || ask === "silent" || ask === "health") return { mode: "snapshot", stream: "device_shadow", fields: ["online"], ...scope, seriesLimit: EVERY_DEVICE };

  const { stream, field, cohort, aggregation, groupBy } = spec.query;
  // A panel pinned to the whole fleet is explained as it is drawn.
  const deviceId = ask === "summary" && spec.query.scope === "fleet" ? undefined : scope.deviceId;
  const base = { ...scope, stream, fields: [field], cohort: cohort ?? undefined, deviceId };
  if (readsDevices({ ask, spec })) return { ...base, mode: "snapshot", seriesLimit: EVERY_DEVICE };
  return {
    ...base,
    mode: "timeseries",
    aggregation: deviceId ? undefined : aggregation,
    groupBy: deviceId ? undefined : (groupBy ?? undefined),
    // As the panel asks for it, so the two show the same last figure.
    maxPoints: spec.viz === "stat" || spec.viz === "gauge" ? 90 : 360,
    seriesLimit: ask === "summary" ? 6 : 40,
  };
}

/* -------------------------------------------------------------- the words */

export interface AnswerItem {
  label: string;
  value: string;
  level?: Threshold["level"];
}

export interface AnswerWords {
  lines: string[];
  items: AnswerItem[];
  /** What the items are, for their heading. */
  itemsAre: string;
  /** Who is not in the figures. Null when nobody was left out. */
  leftOut: string | null;
}

/** "14:05", or "23 Dec, 14:05" when it was not the day being read about. */
export function moment(ms: number, relativeTo: number): string {
  const same = new Date(ms).toDateString() === new Date(relativeTo).toDateString();
  return same ? clockHM(ms) : `${new Date(ms).toLocaleDateString("en-GB", { day: "numeric", month: "short" })}, ${clockHM(ms)}`;
}

const count = (n: number, one: string, many = `${one}s`) => `${n.toLocaleString("en-US")} ${n === 1 ? one : many}`;
const areIs = (n: number) => (n === 1 ? "is" : "are");

/** The scope and window every answer is about. */
export function scopeWords({ place, spec }: Pick<AskedOf, "place" | "spec">): string {
  const cohort = spec?.query.cohort ? `cohort ${spec.query.cohort}` : null;
  return [getFleet(place.fleetId)?.name ?? place.fleetId, place.deviceId ?? place.region, cohort, rangeLabel(place.range)].filter(Boolean).join(" · ");
}

export function emptyWords(reason: EmptyReason, { spec, place }: Pick<AskedOf, "spec" | "place">): string {
  const reading = spec ? (fieldOf(spec)?.label ?? spec.title) : "This";
  if (reason === "no-devices") return "No devices match this scope, so there is nothing to answer from.";
  if (reason === "never-reported") return `${place.deviceId ?? "This project"} never sends “${reading}”, so there is no answer. That is different from zero.`;
  return `Nothing was recorded for “${reading}” in the ${rangeLabel(place.range)}. That is different from zero.`;
}

const byLimit = (spec: PanelSpec) => [...effectiveThresholds(spec)].sort((a, b) => a.value - b.value);
const levelOf = (value: number, limits: readonly Threshold[]) => limits.filter((t) => value >= t.value).at(-1)?.level;

function leftOutWords(stale: number, total: number): string | null {
  if (stale === 0) return null;
  return `${stale.toLocaleString("en-US")} of ${count(total, "device")} ${areIs(stale)} not reporting and ${areIs(stale)} left out.`;
}

export function answerWords(asked: AskedOf, result: Extract<QueryResult, { status: "ok" }>): AnswerWords {
  const { ask, spec, asOf } = asked;
  const { rows, series, freshness } = result;
  const live = rows.filter((r) => !r.stale);
  const none: AnswerWords = { lines: [], items: [], itemsAre: "", leftOut: null };

  if (ask === "silent" || !spec) return ask === "silent" ? silentWords(rows, asOf) : healthWords(rows);

  if (readsDevices(asked) ? live.length === 0 : series.length === 0) {
    const all = freshness.totalCount === 1 ? "This device is not reporting" : `None of the ${freshness.totalCount.toLocaleString("en-US")} devices is reporting`;
    return { ...none, lines: [`${all}, so there is no current answer. The last reading came at ${moment(freshness.lastAt, asOf)}.`] };
  }

  const field = fieldOf(spec);
  const name = field?.label ?? spec.title;
  const unit = unitFor(spec);
  const decimals = field?.integer ? 0 : spec.options.decimals;
  const say = (v: number) => formatValue(v, unit, decimals);
  const limits = byLimit(spec);
  const leftOut = leftOutWords(freshness.staleCount, freshness.totalCount);

  if (readsDevices(asked)) {
    if (field?.kind === "enum") return { ...none, ...stateWords(live, field.values ?? [], name), leftOut };
    if (isFlag(spec)) {
      const on = live.filter((r) => r.value >= 1);
      return {
        lines: [`${name}: ${on.length.toLocaleString("en-US")} of ${count(live.length, "reporting device")}.`],
        items: on.slice(0, TOP).map((r) => ({ label: r.deviceId, value: r.model })),
        itemsAre: on.length > TOP ? `First ${TOP} of ${on.length}` : "Devices",
        leftOut,
      };
    }
    const lowest = ask === "lowest";
    const ranked = [...live].sort((a, b) => (lowest ? a.value - b.value : b.value - a.value));
    const items = ranked.slice(0, TOP).map((r): AnswerItem => ({ label: r.deviceId, value: say(r.value), level: levelOf(r.value, limits) }));
    const itemsAre = `${lowest ? "Lowest" : "Highest"} ${items.length === 1 ? "device" : `${items.length} devices`}`;
    const first = ranked[0]!;

    if (ask === "summary") {
      const stats = computeStats([], live, { ...freshness, staleCount: 0 }, limits);
      return { lines: [narrateLocally(stats, spec.title, unit, decimals, asOf), overLimit(live, limits, name, say).at(0) ?? ""].filter(Boolean), items, itemsAre, leftOut };
    }
    const lines = ask === "over" ? overLimit(live, limits, name, say) : [];
    if (ask !== "over" || live.every((r) => levelOf(r.value, limits) === undefined)) {
      lines.push(live.length === 1 ? `${first.deviceId} is at ${say(first.value)}.` : `${first.deviceId} is ${lowest ? "lowest" : "highest"} at ${say(first.value)}${ask === "over" ? "" : ` for ${name}`}.`);
    }
    return { lines, items, itemsAre, leftOut };
  }

  const stats = computeStats(series, [], freshness, limits);
  // The narration counts the silent devices itself.
  if (ask === "summary") return { lines: [narrateLocally({ ...stats, freshness: { ...freshness, staleCount: 0 } }, spec.title, unit, decimals, asOf)], ...groups(stats, say), leftOut };
  const measured = asked.place.deviceId ? "reading" : AGGREGATION_LABELS[derived(spec) ? "sum" : spec.query.aggregation];
  return { lines: ask === "why" ? whyWords(stats, limits, asked, name, say) : levelWords(stats, series[0]!.points[0]![0], asked, name, measured, say), ...groups(stats, say), leftOut };
}

function overLimit(live: readonly SnapshotRow[], limits: readonly Threshold[], name: string, say: (v: number) => string): string[] {
  const [lowest, ...higher] = limits;
  if (!lowest) return [`No limit is set for ${name}, so none can be called too high.`];
  const over = live.filter((r) => r.value >= lowest.value).length;
  const lines = [
    live.length === 1
      ? `This device is ${over ? "at or above" : "under"} the ${LEVEL_LABELS[lowest.level]} limit of ${say(lowest.value)} for ${name}.`
      : `${over === 0 ? "None" : over.toLocaleString("en-US")} of the ${live.length.toLocaleString("en-US")} reporting devices ${over > 1 ? "are" : "is"} at or above the ${LEVEL_LABELS[lowest.level]} limit of ${say(lowest.value)} for ${name}.`,
  ];
  if (over > 0) {
    for (const t of higher) {
      const n = live.filter((r) => r.value >= t.value).length;
      lines.push(`${live.length === 1 ? (n ? "It" : "It is not, however,") : n === 0 ? "None" : n.toLocaleString("en-US")}${live.length === 1 && !n ? "" : n > 1 ? " are" : " is"} at or above the ${LEVEL_LABELS[t.level]} limit of ${say(t.value)}.`);
    }
  }
  return lines;
}

function stateWords(live: readonly SnapshotRow[], values: readonly string[], name: string): Pick<AnswerWords, "lines" | "items" | "itemsAre"> {
  const tally = values.map((v, i) => ({ v, n: live.filter((r) => Math.round(r.value) === i).length })).sort((a, b) => b.n - a.n);
  const top = tally[0];
  return {
    lines: top ? [`${name}: “${top.v}” is the most common, on ${top.n.toLocaleString("en-US")} of ${count(live.length, "reporting device")}.`] : [],
    items: tally.map(({ v, n }) => ({ label: v, value: count(n, "device") })),
    itemsAre: "By state",
  };
}

function groups(stats: PanelStats, say: (v: number) => string): Pick<AnswerWords, "items" | "itemsAre"> {
  if (stats.series.length < 2) return { items: [], itemsAre: "" };
  const sorted = [...stats.series].sort((a, b) => b.last - a.last);
  return { items: sorted.map((s) => ({ label: s.label, value: `${say(s.last)}${s.stale ? " (stale)" : ""}` })), itemsAre: "Latest by group" };
}

const moved = (delta: number, say: (v: number) => string) => (say(Math.abs(delta)) === say(0) ? "unchanged" : `${delta > 0 ? "up" : "down"} ${say(Math.abs(delta))}`);

function levelWords(stats: PanelStats, from: number, { asOf }: AskedOf, name: string, measured: string, say: (v: number) => string): string[] {
  const [only] = stats.series;
  if (!only) return [];
  const since = moment(from, asOf);
  if (stats.series.length === 1) {
    return [`${name}: the ${measured} is ${say(only.last)}, ${moved(only.delta, say)} since ${since}.`, `It ranged from ${say(only.min)} to ${say(only.max)} in that time.`];
  }
  const sorted = [...stats.series].sort((a, b) => b.last - a.last);
  const high = sorted[0]!;
  const low = sorted.at(-1)!;
  return [`${name}, ${measured}: ${high.label} is highest at ${say(high.last)} and ${low.label} is lowest at ${say(low.last)}.`];
}

function whyWords(stats: PanelStats, limits: readonly Threshold[], { asOf, place }: AskedOf, name: string, say: (v: number) => string): string[] {
  const lines: string[] = [];
  const grouped = stats.series.length > 1;
  const labelOf = (key: string) => stats.series.find((s) => s.key === key)?.label ?? key;
  const lowest = limits[0];
  if (lowest) {
    const [first] = stats.breaches.filter((b) => b.threshold === lowest.value).sort((a, b) => a.firstAt - b.firstAt);
    lines.push(
      first
        ? `${name} was first at or above the ${LEVEL_LABELS[lowest.level]} limit of ${say(lowest.value)} at ${moment(first.firstAt, asOf)}${grouped ? `, in ${labelOf(first.key)}` : ""}.`
        : `${name} stayed under the ${LEVEL_LABELS[lowest.level]} limit of ${say(lowest.value)} for the ${rangeLabel(place.range)}.`,
    );
  }
  const most = [...stats.series].sort((a, b) => Math.abs(b.delta) - Math.abs(a.delta))[0];
  if (most) lines.push(`${grouped ? `${most.label} moved most: ` : `${name} is `}${moved(most.delta, say)} over the window, to ${say(most.last)}.`);
  lines.push("This is what the data shows. It doesn't say what caused it.");
  return lines;
}

function silentWords(rows: readonly SnapshotRow[], asOf: number): AnswerWords {
  const silent = rows.filter((r) => r.stale).sort((a, b) => b.lastAt - a.lastAt);
  const items = silent.slice(0, TOP).map((r) => ({ label: r.deviceId, value: `last seen ${moment(r.lastAt, asOf)}` }));
  const only = rows.length === 1 ? rows[0] : undefined;
  const line = only
    ? `${only.deviceId} is ${only.stale ? "not reporting" : "reporting"}. Its last check-in was at ${moment(only.lastAt, asOf)}.`
    : `${(rows.length - silent.length).toLocaleString("en-US")} of ${count(rows.length, "device")} are reporting; ${silent.length.toLocaleString("en-US")} ${areIs(silent.length)} not.`;
  return { lines: [line], items: only ? [] : items, itemsAre: silent.length > TOP ? `Most recently lost, ${TOP} of ${silent.length}` : "Not reporting", leftOut: null };
}

function healthWords(rows: readonly SnapshotRow[]): AnswerWords {
  const live = rows.filter((r) => !r.stale);
  const degraded = live.filter((r) => r.health === ("degraded" satisfies HealthClass));
  const silent = rows.length - live.length;
  const fine = live.length - degraded.length;
  const worst = [...new Set(degraded.map((r) => r.model))].map((model) => ({ model, n: degraded.filter((r) => r.model === model).length })).sort((a, b) => b.n - a.n)[0];
  const lines =
    degraded.length === 0 && silent === 0
      ? [`${rows.length === 1 ? "This device is" : `All ${count(rows.length, "device")} are`} reporting, and none is marked degraded.`]
      : [`${degraded.length.toLocaleString("en-US")} of ${count(rows.length, "device")} ${areIs(degraded.length)} degraded and ${silent.toLocaleString("en-US")} ${areIs(silent)} not reporting.`];
  if (worst && worst.n > 1) lines.push(`${worst.model} has the most degraded devices: ${worst.n} of ${degraded.length}.`);
  lines.push("This covers reporting and device health, not every reading's limit.");
  return {
    lines,
    items: [
      { label: "Healthy", value: count(fine, "device") },
      { label: "Degraded", value: count(degraded.length, "device") },
      { label: "Not reporting", value: count(silent, "device") },
    ],
    itemsAre: "Devices",
    leftOut: null,
  };
}

/** One-tap next questions. Each is worded so that it reads as itself. */
export function nextQuestions({ ask, spec, place }: AskedOf): string[] {
  if (!spec || ask === "silent" || ask === "health") return ask === "health" ? ["Which devices are not reporting?"] : ["Is anything wrong with my fleet?"];
  const one = place.deviceId !== null;
  const plainReading = !isFlag(spec) && !isStates(spec) && !derived(spec);
  const ideas: Array<[Ask, string]> = [
    ...(plainReading && !one && effectiveThresholds(spec).length > 0 ? ([["over", "Which devices are over the limit?"]] as Array<[Ask, string]>) : []),
    ...(plainReading && !one ? ([["highest", "Which devices are highest?"]] as Array<[Ask, string]>) : []),
    ...(isStates(spec) ? [] : ([["why", "What changed?"]] as Array<[Ask, string]>)),
    ...(one || isStates(spec) ? [] : ([["level", "Which region is highest?"]] as Array<[Ask, string]>)),
  ];
  return ideas.filter(([kind]) => kind !== ask).map(([, words]) => words).slice(0, 3);
}
