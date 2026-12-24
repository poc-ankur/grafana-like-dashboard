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

import type { Dashboard } from "../domain/panelSpec";

/** Bump with every PanelSpec change, and add the step to `migrate`. */
export const SCHEMA_VERSION = 7;

/* v6 is a wording change, not a shape change: stock titles and descriptions
 * were rewritten in plain language. Saved text is replaced only where it still
 * matches the old stock wording exactly, so anything a user typed is kept. */
const V6_TITLES = new Map([
  ["Fleet SOC", "Average charge"],
  ["SOC distribution", "Battery charge distribution"],
  ["SOC by model", "Battery charge by model"],
  ["Low SOC alerts", "Low battery alerts"],
  ["Cell imbalance (p95)", "Cell imbalance (95th percentile)"],
  ["Traction pack SOC (electric)", "Truck battery charge (electric)"],
  ["Canary update duration (p95)", "Test group update time (95th percentile)"],
  ["Device → console latency (p95)", "Device to console delay (95th percentile)"],
  ["Speed vs regen", "Speed vs regenerative braking"],
  ["Charging energy per bucket", "Charging energy over time"],
  ["Cohort B · update_firmware state", "Cohort B · firmware update state"],
  ["update_firmware progress by device", "Firmware update progress by device"],
  ["Devices offline · no heartbeat", "Devices offline · not checking in"],
  ["update_firmware rolled back", "Firmware updates rolled back"],
  ["update_firmware failures", "Firmware update failures"],
  ["update_firmware completed", "Firmware updates completed"],
  ["update_firmware progress", "Firmware update progress"],
]);

const V6_DESCRIPTIONS = new Map([
  ["BMS signals and battery alerts. Six B1 packs are running hot right now.", "Battery readings and alerts. Six B1 battery packs are running hot right now."],
  ["update_firmware to 2.6.0, phased by cohort. Cohort B is failing and rolling back.", "Firmware update to 2.6.0, rolled out cohort by cohort. Cohort B is failing and rolling back."],
  ["Bytebeam's own ingest, MQTT and action dispatch. Inferred metrics; the regional dip and its backlog flush show here.", "Bytebeam's own data intake, MQTT and action delivery. These figures are estimates; a regional outage and the catch-up after it show here."],
]);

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

  if (from < 5) {
    // v5 adds query.cohort (a per-panel rollout-cohort filter) and "cohort" as
    // a groupBy value. Every existing panel is explicitly unfiltered, so it
    // reads exactly what it read before. The groupBy enum only widened, so no
    // stored value needs rewriting. v5 also stores a list of dashboards rather
    // than one; that envelope change is the store's (see mergeLegacy), not a
    // per-dashboard step.
    const d = current as { panels?: Array<Record<string, unknown>> };
    for (const panel of d.panels ?? []) {
      const query = panel.query as Record<string, unknown> | undefined;
      if (query && query.cohort === undefined) query.cohort = null;
    }
  }

  if (from < 6) {
    const d = current as { description?: unknown; panels?: Array<Record<string, unknown>> };
    if (typeof d.description === "string") d.description = V6_DESCRIPTIONS.get(d.description) ?? d.description;
    for (const panel of d.panels ?? []) {
      if (typeof panel.title !== "string") continue;
      // The ask bar suffixes " · cohort B" to its titles; rename the part before it.
      const [, base = "", cohort = ""] = /^(.*?)( · cohort [A-D])?$/.exec(panel.title) ?? [];
      const renamed = V6_TITLES.get(base);
      if (renamed) panel.title = renamed + cohort;
    }
  }

  if (from < 7) {
    // v7 replaces the Geo scatter panel with Map. Its latitude/longitude pair
    // becomes the map's own position, so the panel's reading moves to GPS
    // accuracy and its colours stay the health colours it had.
    const d = current as { panels?: Array<Record<string, unknown>> };
    for (const panel of d.panels ?? []) {
      if (panel.viz !== "geoScatter") continue;
      panel.viz = "map";
      const query = panel.query as Record<string, unknown> | undefined;
      if (query) {
        query.extraFields = [];
        if (query.stream === "gps" && (query.field === "lat" || query.field === "lon")) query.field = "hdop";
      }
      const options = panel.options as Record<string, unknown> | undefined;
      if (options) options.map = { colorBy: "health", size: null, cluster: true };
    }
  }

  return current;
}

/**
 * Fold a v1–v4 single dashboard into the v5 list. It takes the slot of the
 * seed with the same id (every pre-v5 dashboard is "default", Fleet
 * Overview's id) so the user's customised overview replaces the stock one
 * rather than appearing twice; anything else is kept alongside the seeds.
 */
export function mergeLegacy(legacy: Dashboard, seeds: Dashboard[]): Dashboard[] {
  const slot = seeds.findIndex((d) => d.id === legacy.id);
  if (slot < 0) return [...seeds, legacy];
  const seed = seeds[slot]!;
  // The seed's name too: names are not user-editable, so a legacy name is
  // only ever the old stock one ("Fleet overview").
  const merged: Dashboard = { ...legacy, name: seed.name, projectId: legacy.projectId ?? seed.projectId, description: legacy.description ?? seed.description };
  return seeds.map((d, i) => (i === slot ? merged : d));
}
