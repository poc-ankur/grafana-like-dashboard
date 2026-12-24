/**
 * When to offer help nobody asked for. Each sign has a threshold, and outside a
 * lesson at most one offer is made per visit. The guide offers; it never acts.
 */

export const STUCK_MS = 30_000;
export const MISSES = 3;
export const REGRET_MS = 60_000;
export const BROKEN_MS = 20_000;

export type OfferKind = "add-delete" | "broken" | "search-again";

export interface Offer {
  kind: OfferKind;
  text: string;
  lessonId: "ask" | null;
  topicId: string | null;
}

export interface Signs {
  /** When the panel last added was added, if it has since been deleted. */
  addedThenDeletedMs: number | null;
  /** How long a panel has shown empty or failed. */
  brokenMs: number;
  /** The Help search made a second time, or null. */
  repeatedSearch: string | null;
}

export function offerFor(signs: Signs): Offer | null {
  if (signs.addedThenDeletedMs !== null && signs.addedThenDeletedMs <= REGRET_MS)
    return { kind: "add-delete", text: "Not the panel you wanted? A short lesson shows how to shape one before adding it.", lessonId: "ask", topicId: null };
  if (signs.brokenMs >= BROKEN_MS) return { kind: "broken", text: "A panel has had nothing to show for a while. Shall I explain why that happens?", lessonId: null, topicId: "stale" };
  if (signs.repeatedSearch) return { kind: "search-again", text: `Still looking for “${signs.repeatedSearch}”? I can take you through the basics.`, lessonId: null, topicId: "start-ask" };
  return null;
}

/** Remembers Help searches, and says when one is made again. */
export function repeated(searches: readonly string[], query: string): { searches: readonly string[]; again: string | null } {
  const word = query.trim().toLowerCase();
  if (word.length < 3 || searches.at(-1) === word) return { searches, again: null };
  return { searches: [...searches, word], again: searches.includes(word) ? word : null };
}
