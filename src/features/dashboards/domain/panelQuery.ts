/**
 * Panel request builder — turns a PanelSpec plus the current scope into the
 * QueryRequest useQuery sends. Pulled out as a pure function (no hooks, no
 * React) so Orbit's chrome (docs/ui-revamp-plan.md P6) can ask the same
 * question Panel.tsx does — "what is this panel showing right now" — without
 * duplicating the aggregation/grouping/scope-pinning rules by hand.
 */

import { VIZ_REGISTRY } from "../../../shared/charts/registry";
import { resolveRange, type RangeKey } from "../../../shared/time";
import type { QueryRequest } from "../../../shared/query/types";
import { mapOptions, type PanelSpec } from "./panelSpec";

export interface ScopeContext {
  fleetId: string;
  deviceId: string | null;
  region: string | null;
  range: RangeKey;
  now: number;
}

/**
 * Rows a snapshot asks for. A table shows a readable slice; every other
 * snapshot chart (donut, histogram, treemap, funnel, box plot, scatter) is a
 * distribution, and a distribution over the first 200 devices of a 1,200-device
 * project would present a sample as the fleet. One row per device is cheap —
 * a single sample each — so those ask for every device.
 */
export const TABLE_ROW_LIMIT = 200;
export const DISTRIBUTION_ROW_LIMIT = 5000;

export function buildPanelRequest(spec: PanelSpec, ctx: ScopeContext): QueryRequest {
  const snapshot = VIZ_REGISTRY[spec.viz].mode === "snapshot";
  // A panel pinned to a scope ignores the bar; "inherit" follows it — the
  // same rule Panel.tsx applies, kept in one place so the two cannot drift.
  const effectiveDevice = spec.query.scope === "fleet" ? undefined : (ctx.deviceId ?? undefined);
  const { from, to } = resolveRange(ctx.range, ctx.now);
  // A map draws every device where it is, so it takes no aggregation or
  // grouping; one step is "now" (playback asks for more, see useMapQueries).
  if (spec.viz === "map") {
    return {
      mode: "track",
      stream: spec.query.stream,
      fields: [spec.query.field],
      size: mapOptions(spec).size ?? undefined,
      fleetId: ctx.fleetId,
      deviceId: effectiveDevice,
      region: ctx.region ?? undefined,
      cohort: spec.query.cohort ?? undefined,
      from,
      to,
      maxPoints: 1,
    };
  }
  return {
    mode: snapshot ? "snapshot" : "timeseries",
    stream: spec.query.stream,
    fields: [spec.query.field, ...spec.query.extraFields],
    fleetId: ctx.fleetId,
    deviceId: effectiveDevice,
    region: ctx.region ?? undefined,
    cohort: spec.query.cohort ?? undefined,
    from,
    to,
    aggregation: effectiveDevice ? undefined : spec.query.aggregation,
    groupBy: effectiveDevice ? undefined : (spec.query.groupBy ?? undefined),
    maxPoints: spec.viz === "stat" || spec.viz === "gauge" ? 90 : 360,
    seriesLimit: snapshot ? (spec.viz === "table" ? TABLE_ROW_LIMIT : DISTRIBUTION_ROW_LIMIT) : 6,
    rowOrder: spec.viz === "table" ? "stale-first" : undefined,
  };
}
