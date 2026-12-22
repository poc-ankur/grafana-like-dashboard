/**
 * Schema versioning for saved dashboards.
 *
 * A dashboard tool whose saved layouts break on the next release is worse than
 * one that never saved, so every stored dashboard carries the version it was
 * written at, and `migrate` brings any older one forward. Each step moves one
 * version, oldest first, so a dashboard saved by any released build still opens.
 * Pure (no storage, no React): migrate.test.ts holds a fixture for each old shape.
 *
 * Changing PanelSpec means a new step here and a new fixture there (CLAUDE.md 2.2).
 */

/** Bump with every PanelSpec change, and add the step to `migrate`. */
export const SCHEMA_VERSION = 4;

/**
 * Migrations run oldest-first. Each step moves one version forward, so a
 * dashboard saved by any released build still opens.
 */
export function migrate(from: number, data: unknown): unknown {
  let current = data;

  if (from < 2) {
    // v1 stored thresholds as a bare number array.
    const d = current as { panels?: Array<Record<string, unknown>> };
    for (const panel of d.panels ?? []) {
      const options = panel.options as Record<string, unknown> | undefined;
      if (options && Array.isArray(options.thresholds) && typeof options.thresholds[0] === "number") {
        options.thresholds = (options.thresholds as number[]).map((value) => ({ value, level: "warn" }));
      }
    }
  }

  if (from < 3) {
    // v2 allowed query.fields: string[]; v3 is a single field per panel.
    const d = current as { panels?: Array<Record<string, unknown>> };
    for (const panel of d.panels ?? []) {
      const query = panel.query as Record<string, unknown> | undefined;
      if (query && Array.isArray(query.fields)) {
        query.field = query.fields[0] ?? "";
        delete query.fields;
      }
      if (query && query.useCatalogThresholds === undefined) {
        const options = (panel.options ?? {}) as Record<string, unknown>;
        if (options.useCatalogThresholds === undefined) options.useCatalogThresholds = true;
        panel.options = options;
      }
    }
  }

  if (from < 4) {
    // v3 held one layout per panel; v4 lets each of the four Dashboards view
    // styles position a panel independently (ADR 0002), since editing is now
    // live in all four and a drag in one must never move the panel in
    // another. Every existing dashboard's arrangement becomes Board's
    // arrangement — unchanged — and starts out identical in the other three,
    // a predictable default the user can then rearrange per view, rather
    // than a guess at a composition nobody has customised yet.
    const d = current as { panels?: Array<Record<string, unknown>> };
    for (const panel of d.panels ?? []) {
      const layout = panel.layout;
      if (layout !== undefined) {
        panel.layouts = {
          board: layout,
          orbit: structuredClone(layout),
          ledger: structuredClone(layout),
          topology: structuredClone(layout),
        };
        delete panel.layout;
      }
      const query = panel.query as Record<string, unknown> | undefined;
      if (query && query.extraFields === undefined) query.extraFields = [];
    }
  }

  return current;
}
