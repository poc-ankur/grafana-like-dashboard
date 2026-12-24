/**
 * Validation and repair.
 *
 * A model response is never trusted structurally. It is parsed with the
 * PanelSpec schema, and any field it names that does not exist in the catalog
 * is repaired to the nearest real one — and the repair is reported, so the UI
 * can show what it did instead of quietly guessing.
 *
 * Silent correction is the failure mode to avoid here. A tool that picks a
 * different temperature from the one you meant, and says nothing, is worse
 * than one that asks.
 */

import { catalogEntries, fieldExists, type CatalogEntry } from "../../dashboards/domain/panelSpec";

export interface Repair {
  /** The last two correct nothing: they report a part of the request the panel
   *  leaves out, and a reading the project never sends. */
  what: "stream" | "field" | "cohort" | "unapplied" | "unavailable";
  from: string;
  to: string;
  note: string;
}

/** Levenshtein, capped — we only care whether two short identifiers are close. */
export function editDistance(a: string, b: string): number {
  const m = a.length;
  const n = b.length;
  if (m === 0) return n;
  if (n === 0) return m;
  let prev = Array.from({ length: n + 1 }, (_, i) => i);
  for (let i = 1; i <= m; i++) {
    const row = [i, ...new Array<number>(n).fill(0)];
    for (let j = 1; j <= n; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      row[j] = Math.min(row[j - 1]! + 1, prev[j]! + 1, prev[j - 1]! + cost);
    }
    prev = row;
  }
  return prev[n]!;
}

function normalise(text: string): string {
  return text.toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
}

/** How well a catalog entry matches free text: token overlap, then edit distance. */
export function scoreEntry(entry: CatalogEntry, text: string): number {
  const needle = normalise(text);
  const haystacks = [normalise(entry.field), normalise(entry.label), normalise(`${entry.stream} ${entry.field}`)];

  let best = 0;
  for (const hay of haystacks) {
    if (hay === needle) return 100;
    const hayTokens = new Set(hay.split(" "));
    const needleTokens = needle.split(" ").filter(Boolean);
    const overlap = needleTokens.filter((t) => hayTokens.has(t)).length;
    const coverage = needleTokens.length === 0 ? 0 : overlap / needleTokens.length;
    const distance = editDistance(hay, needle);
    const closeness = 1 - distance / Math.max(hay.length, needle.length, 1);
    best = Math.max(best, coverage * 70 + closeness * 30);
  }
  return best;
}

function entryWords(entry: CatalogEntry): Set<string> {
  return new Set(normalise(`${entry.label} ${entry.stream} ${entry.field}`).split(" "));
}

function typoDistance(entry: CatalogEntry, needle: string): number {
  return Math.min(editDistance(normalise(entry.field), needle), editDistance(normalise(entry.label), needle));
}

function isTypoOf(entry: CatalogEntry, needle: string): boolean {
  const allowed = needle.length >= 8 ? 2 : needle.length >= 5 ? 1 : 0;
  return allowed > 0 && typoDistance(entry, needle) <= allowed;
}

/**
 * The only entry that has every word asked for (or, failing that, the closest
 * one a typo away). "motor temperature" names one reading even though the
 * controller's temperature scores close behind it; "temperature" names several.
 * `extreme` settles a max/min pair of the same reading: "max cell temperature".
 */
export function onlyFullMatch(text: string, entries: CatalogEntry[], extreme?: "max" | "min"): CatalogEntry | null {
  const needle = normalise(text);
  if (!needle) return null;
  const full = entries.filter((e) => {
    const words = entryWords(e);
    return needle.split(" ").every((w) => words.has(w));
  });
  if (full.length === 1) return full[0]!;
  if (full.length > 1) {
    const oneStream = full.every((e) => e.stream === full[0]!.stream);
    const settled = extreme && oneStream ? full.filter((e) => entryWords(e).has(extreme)) : [];
    return settled.length === 1 ? settled[0]! : null;
  }
  const typos = entries.filter((e) => isTypoOf(e, needle)).sort((a, b) => typoDistance(a, needle) - typoDistance(b, needle));
  const [first, second] = typos;
  if (!first || (second && typoDistance(second, needle) === typoDistance(first, needle))) return null;
  return first;
}

/**
 * Is this match good enough to act on? Ranking always has a winner, however
 * poor, so the winner alone proves nothing. "strong" is most of the words, or a
 * typo in one; "weak" is worth offering as a choice; "none" is not a match.
 */
export function matchStrength(entry: CatalogEntry, text: string): "strong" | "weak" | "none" {
  const needle = normalise(text);
  if (isTypoOf(entry, needle)) return "strong";
  const words = entryWords(entry);
  if (!needle.split(" ").some((w) => words.has(w))) return "none";
  return scoreEntry(entry, text) >= 45 ? "strong" : "weak";
}

export function rankFields(text: string, limit = 4, entries: CatalogEntry[] = catalogEntries()): CatalogEntry[] {
  return entries
    .map((entry) => ({ entry, score: scoreEntry(entry, text) }))
    .sort((a, b) => b.score - a.score)
    .slice(0, limit)
    .map((r) => r.entry);
}

export interface RepairOutcome {
  stream: string;
  fieldKey: string;
  repairs: Repair[];
  ok: boolean;
}

/**
 * Snap a stream/field pair onto the catalog. Returns the repairs made so the
 * caller can surface them rather than absorb them.
 */
export function repairField(stream: string, fieldKey: string): RepairOutcome {
  if (fieldExists(stream, fieldKey)) {
    return { stream, fieldKey, repairs: [], ok: true };
  }

  // Score against the field alone. Including the stream name in the needle
  // lets a correct stream carry an unrecognisable field over the bar — which
  // is how "cpu usage" on the motor stream silently became a motor field.
  const candidates = catalogEntries()
    .map((entry) => ({ entry, score: scoreEntry(entry, fieldKey) }))
    .sort((a, b) => b.score - a.score);

  const best = candidates[0];
  // 45 is roughly "most of the words match, or it is one or two typos away".
  // Below that, asking is the right answer; guessing is not.
  if (!best || best.score < 45) {
    return { stream, fieldKey, repairs: [], ok: false };
  }

  const repairs: Repair[] = [];
  if (best.entry.stream !== stream) {
    repairs.push({
      what: "stream",
      from: stream,
      to: best.entry.stream,
      note: `Read stream “${stream}” as ${best.entry.stream}`,
    });
  }
  if (best.entry.field !== fieldKey) {
    repairs.push({
      what: "field",
      from: fieldKey,
      to: best.entry.field,
      note: `Read “${fieldKey}” as ${best.entry.stream}.${best.entry.field}`,
    });
  }

  return { stream: best.entry.stream, fieldKey: best.entry.field, repairs, ok: true };
}

/**
 * Is this request ambiguous enough that guessing would be wrong? Several
 * catalog entries scoring nearly the same means the user said something like
 * "temperature" and there are three of them.
 */
export function ambiguousMatches(text: string, within = 12, entries: CatalogEntry[] = catalogEntries()): CatalogEntry[] {
  const scored = entries
    .map((entry) => ({ entry, score: scoreEntry(entry, text) }))
    .sort((a, b) => b.score - a.score);

  const top = scored[0];
  if (!top || top.score < 30) return [];
  const close = scored.filter((s) => top.score - s.score <= within);
  return close.length > 1 ? close.slice(0, 4).map((s) => s.entry) : [];
}
