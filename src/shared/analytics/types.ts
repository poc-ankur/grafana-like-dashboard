/**
 * Shapes shared by stats and narration.
 *
 * A threshold here is structural, not `features/dashboards`'s `PanelThreshold` —
 * `shared/` never imports from `features/` (see CLAUDE.md §3), so this layer
 * names its own shape and relies on it being identical to the panel schema's,
 * which Zod infers to exactly this.
 */

export interface Threshold {
  value: number;
  level: "warn" | "crit";
}
