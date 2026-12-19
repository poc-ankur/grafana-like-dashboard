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
import type { PanelSpec } from "./panelSpec";

export interface ScopeContext {
  fleetId: string;
  deviceId: string | null;
  region: string | null;
  range: RangeKey;
  now: number;
}

export function buildPanelRequest(spec: PanelSpec, ctx: ScopeContext): QueryRequest {
  const snapshot = VIZ_REGISTRY[spec.viz].mode === "snapshot";
  // A panel pinned to a scope ignores the bar; "inherit" follows it — the
  // same rule Panel.tsx applies, kept in one place so the two cannot drift.
  const effectiveDevice = spec.query.scope === "fleet" ? undefined : (ctx.deviceId ?? undefined);
  const { from, to } = resolveRange(ctx.range, ctx.now);
  return {
    mode: snapshot ? "snapshot" : "timeseries",
    stream: spec.query.stream,
    fields: [spec.query.field, ...spec.query.extraFields],
    fleetId: ctx.fleetId,
    deviceId: effectiveDevice,
    region: ctx.region ?? undefined,
    from,
    to,
    aggregation: effectiveDevice ? undefined : spec.query.aggregation,
    groupBy: effectiveDevice ? undefined : (spec.query.groupBy ?? undefined),
    maxPoints: spec.viz === "stat" || spec.viz === "gauge" ? 90 : 360,
    seriesLimit: snapshot ? 200 : 6,
  };
}
