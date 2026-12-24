/** The list of saved conversations: newest first, under the day they were last
 *  used. */

import type { Conversation } from "./conversation";

export interface HistoryGroup {
  label: "Today" | "Yesterday" | "Previous 7 days" | "Older";
  conversations: Conversation[];
}

const LABELS = ["Today", "Yesterday", "Previous 7 days", "Older"] as const;

/** Midnight, `daysAgo` calendar days back. Not a multiple of 24 hours, which is
 *  wrong on the two days a year the clocks change. */
function midnight(now: number, daysAgo: number): number {
  const d = new Date(now);
  return new Date(d.getFullYear(), d.getMonth(), d.getDate() - daysAgo).getTime();
}

export function groupHistory(all: readonly Conversation[], now = Date.now()): HistoryGroup[] {
  const starts = [midnight(now, 0), midnight(now, 1), midnight(now, 7), -Infinity];
  const sorted = all.filter((c) => c.messages.length > 0).sort((a, b) => b.updatedAt - a.updatedAt);
  return LABELS.map((label, i) => ({
    label,
    conversations: sorted.filter((c) => c.updatedAt >= starts[i]! && (i === 0 || c.updatedAt < starts[i - 1]!)),
  })).filter((g) => g.conversations.length > 0);
}

export const MAX_TITLE_CHARS = 60;

/** What was typed as a new name, or null to keep the old one. */
export function cleanTitle(typed: string): string | null {
  return typed.replace(/\s+/g, " ").trim().slice(0, MAX_TITLE_CHARS).trim() || null;
}
