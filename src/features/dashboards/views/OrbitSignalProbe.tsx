/**
 * Reports one panel's current PanelStats up to OrbitChrome, without
 * rendering anything itself. One of these mounts per Orbit panel that
 * defines a threshold — the same panels PanelGrid renders below, read
 * through the same request builder Panel.tsx uses (panelQuery.ts), so the
 * chrome can never show a number the panel itself disagrees with.
 */

import { useEffect, useMemo } from "react";
import { useQuery } from "../../../shared/query/useQuery";
import { HIGH_PRIORITY } from "../../../shared/query/queryClient";
import { useUi } from "../../../app/uiStore";
import { computeStats } from "../../../shared/analytics/stats";
import { effectiveThresholds, unitFor, type PanelSpec } from "../domain/panelSpec";
import { buildPanelRequest, type ScopeContext } from "../domain/panelQuery";
import type { OrbitSignal } from "../domain/orbitChrome";

interface OrbitSignalProbeProps {
  spec: PanelSpec;
  ctx: ScopeContext;
  /** Null when the panel no longer has anything to compare with its threshold. */
  onSignal: (panelId: string, signal: OrbitSignal | null) => void;
  /** Called once the query has an answer of any kind (ok, empty, error), so
   *  chrome can tell "nothing to report" from "not heard back yet". */
  onSettle?: (panelId: string) => void;
}

export function OrbitSignalProbe({ spec, ctx, onSignal, onSettle }: OrbitSignalProbeProps) {
  const forcedFault = useUi((s) => s.forcedFault);
  const request = useMemo(() => buildPanelRequest(spec, ctx), [spec, ctx]);
  // A forced fault changes what the query returns without changing the request,
  // so it is a dependency of the query itself.
  const { result } = useQuery(request, [request, forcedFault], HIGH_PRIORITY);
  const thresholds = useMemo(() => effectiveThresholds(spec), [spec]);
  const unit = unitFor(spec);

  useEffect(() => {
    if (result.status !== "loading") onSettle?.(spec.id);
    // Loading keeps what was last reported. Any other answer without readings
    // withdraws it, or the header would go on quoting another project or range.
    if (result.status === "loading") return;
    if (result.status !== "ok" || (result.series.length === 0 && result.rows.length === 0)) return onSignal(spec.id, null);
    const stats = computeStats(result.series, result.rows, result.freshness, thresholds);
    onSignal(spec.id, { panelId: spec.id, title: spec.title, unit, decimals: spec.options.decimals, stats, series: result.series });
    // onSignal is a stable setState-backed callback from OrbitChrome; omitting
    // it here (and spec/unit, derived from the same spec already in deps)
    // keeps this from re-reporting on every parent render, only on a real
    // change in what the query returned.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [result, thresholds, spec.id, spec.title, spec.options.decimals, onSettle]);

  return null;
}
