/**
 * Recovering what can be recovered from a saved dashboard that no longer
 * validates.
 *
 * The old behaviour was all-or-nothing: one bad panel made the whole dashboard
 * fail, and it was replaced by the starter board, so a single damaged panel cost
 * the user every other panel. Here each panel is checked on its own: the valid
 * ones are kept and only the broken ones are set aside. Pure (no storage, no
 * React), so every shape of damage is unit-tested without a browser.
 */

import { dashboardSchema, panelSpecSchema, type Dashboard } from "./panelSpec";

export interface SalvageResult {
  /** The rebuilt dashboard, or null when nothing in it could be kept. */
  dashboard: Dashboard | null;
  kept: number;
  dropped: number;
}

const NOTHING: SalvageResult = { dashboard: null, kept: 0, dropped: 0 };

export function salvageDashboard(raw: unknown): SalvageResult {
  if (typeof raw !== "object" || raw === null) return NOTHING;
  const { panels, id, name } = raw as { panels?: unknown; id?: unknown; name?: unknown };
  if (!Array.isArray(panels)) return NOTHING;

  const valid = [];
  const seen = new Set<string>();
  for (const candidate of panels) {
    const parsed = panelSpecSchema.safeParse(candidate);
    // Two panels sharing an id would fight over layout and edit state, so the
    // second is set aside rather than silently merged.
    if (parsed.success && !seen.has(parsed.data.id)) {
      seen.add(parsed.data.id);
      valid.push(parsed.data);
    }
  }

  const dropped = panels.length - valid.length;
  if (valid.length === 0) return { dashboard: null, kept: 0, dropped };

  // The wrapper fields fall back to the starter's own rather than failing the lot.
  const rebuilt = dashboardSchema.safeParse({
    id: typeof id === "string" && id ? id : "default",
    name: typeof name === "string" && name ? name : "Fleet overview",
    panels: valid,
  });
  return rebuilt.success ? { dashboard: rebuilt.data, kept: valid.length, dropped } : { dashboard: null, kept: 0, dropped: panels.length };
}
