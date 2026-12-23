/**
 * Panel — one PanelSpec, rendered.
 *
 * Builds the query from the spec plus the current scope, picks the right body,
 * and offers the narration. Every visualization goes through the same shell,
 * so the six states and the freshness badge are implemented once.
 */

import { useEffect, useMemo, useState, type ReactNode } from "react";
import { PanelShell } from "./PanelShell";
import { VIZ_REGISTRY } from "../../../shared/charts/registry";
import { useQuery } from "../../../shared/query/useQuery";
import { HIGH_PRIORITY } from "../../../shared/query/queryClient";
import type { QueryRequest, QueryResult } from "../../../shared/query/types";
import { getField, getStream } from "../../../shared/catalog/streams";
import { AGGREGATION_LABELS } from "../../../shared/query/labels";
import { effectiveThresholds, mapOptions, unitFor, type PanelSpec } from "../domain/panelSpec";
import { useMapQueries } from "./useMapQueries";
import { buildPanelRequest } from "../domain/panelQuery";
import { RANGES } from "../../../shared/time";
import { useScope } from "../../../shared/scope/scopeStore";
import { useUi } from "../../../app/uiStore";
import { computeStats } from "../../../shared/analytics/stats";
import { narrate, narrateLocally } from "../../../shared/analytics/narrate";

const MAP_EMPTY = {
  "never-reported": {
    title: "No GPS from this project",
    body: "None of the devices in scope has a location to show. Switch to a project with vehicles.",
  },
};

interface PanelProps {
  spec: PanelSpec;
  /** Panels inside the grid get their height from the grid, not from the spec. */
  fill?: boolean;
  /** Drag handle and panel menu, supplied by the grid. */
  actions?: ReactNode;
  /** Reports each result, so a host (the expanded view) can describe it. */
  onResult?: (result: QueryResult) => void;
  /** The expanded view is what the user is looking at right now, so its
   *  queries go ahead of the page's other panels. */
  urgent?: boolean;
}

export function Panel({ spec, fill = false, actions, onResult, urgent = false }: PanelProps) {
  const queryOptions = urgent ? HIGH_PRIORITY : undefined;
  const fleetId = useScope((s) => s.fleetId);
  const deviceId = useScope((s) => s.deviceId);
  const region = useScope((s) => s.region);
  const range = useScope((s) => s.range);
  const now = useScope((s) => s.now);
  const setRange = useScope((s) => s.setRange);
  const setRegion = useScope((s) => s.setRegion);
  const setDevice = useScope((s) => s.setDevice);
  const theme = useUi((s) => s.theme);
  const dashView = useUi((s) => s.dashView);
  const forcedFault = useUi((s) => s.forcedFault);

  const [summary, setSummary] = useState<{ text: string; source: "model" | "computed" } | null>(null);
  const [summarising, setSummarising] = useState(false);

  const fieldSpec = getField(spec.query.stream, spec.query.field);
  const unit = unitFor(spec);
  const thresholds = useMemo(() => effectiveThresholds(spec), [spec]);
  const vizDef = VIZ_REGISTRY[spec.viz];

  // A panel pinned to a scope ignores the bar; "inherit" follows it. This is
  // what lets one dashboard definition be read at two levels.
  const effectiveDevice = spec.query.scope === "fleet" ? undefined : (deviceId ?? undefined);

  // One request builder for the whole app (domain/panelQuery.ts), so the
  // panel and Orbit's chrome can never ask different questions of one spec.
  // `now` comes from the scope store's live ticker, so each tick re-asks.
  const request = useMemo<QueryRequest>(
    () => buildPanelRequest(spec, { fleetId, deviceId, region, range, now }),
    [spec, fleetId, deviceId, region, range, now],
  );

  const { result, refreshing } = useQuery(request, [request, forcedFault], queryOptions);
  useEffect(() => {
    onResult?.(result);
  }, [result, onResult]);

  // Range bars' min/max band is two extra queries, same window, forced to
  // "min" and "max" — the Worker already computes both internally per bucket
  // (see generator.ts's aggregateSeries) but only ever emits the one
  // requested aggregation, so this is the seam without touching that
  // contract. Null under device scope: there is only one device's own
  // reading there, so min/avg/max across devices would be nothing to show.
  const bandRequest = useMemo<QueryRequest | null>(
    () => (spec.viz === "rangeBars" && !effectiveDevice ? request : null),
    [spec.viz, effectiveDevice, request],
  );
  const bandMinRequest = useMemo<QueryRequest | null>(
    () => (bandRequest ? { ...bandRequest, aggregation: "min" } : null),
    [bandRequest],
  );
  const bandMaxRequest = useMemo<QueryRequest | null>(
    () => (bandRequest ? { ...bandRequest, aggregation: "max" } : null),
    [bandRequest],
  );
  const { result: bandMinResult } = useQuery(bandMinRequest, [bandMinRequest, forcedFault], queryOptions);
  const { result: bandMaxResult } = useQuery(bandMaxRequest, [bandMaxRequest, forcedFault], queryOptions);

  // Energy bridge and radar both compare this window to the one immediately
  // before it, same span — one extra query, only for these two, shifted back
  // rather than reaching for a second live scope control that doesn't exist
  // anywhere else on the page.
  const previousRequest = useMemo<QueryRequest | null>(() => {
    if (spec.viz !== "energyBridge" && spec.viz !== "radar") return null;
    const span = request.to - request.from;
    return { ...request, from: request.from - span, to: request.from };
  }, [spec.viz, request]);
  const { result: previousResult } = useQuery(previousRequest, [previousRequest, forcedFault], queryOptions);

  const mapQueries = useMapQueries(request, forcedFault, queryOptions);
  const isMap = spec.viz === "map";

  const widen = () => {
    const i = RANGES.findIndex((r) => r.key === range);
    const next = RANGES[Math.min(i + 1, RANGES.length - 1)];
    if (next) setRange(next.key);
  };

  const explain = async () => {
    if (result.status !== "ok") return;
    setSummarising(true);
    const stats = computeStats(result.series, result.rows, result.freshness, thresholds);
    const fallback = narrateLocally(stats, spec.title, unit, spec.options.decimals);
    const out = await narrate({ title: spec.title, unit: unit ?? undefined, stats, fallback });
    setSummary(out);
    setSummarising(false);
  };

  // Read as the domain names it ("Max cell temperature (°C) · max by model"),
  // with the raw stream.field and its description one hover away, for the
  // firmware engineer who thinks in topics.
  const fieldName = fieldSpec ? `${fieldSpec.label}${unit ? ` (${unit})` : ""}` : `${spec.query.stream}.${spec.query.field}`;
  const cohortNote = spec.query.cohort ? ` · cohort ${spec.query.cohort}` : "";
  // A platform-computed stream is a device count; the Worker sums it whatever
  // the spec says, so the label names what is drawn.
  const aggregationShown = getStream(spec.query.stream)?.derived ? "sum" : spec.query.aggregation;
  const mapSettings = mapOptions(spec);
  const colourName = mapSettings.colorBy === "health" ? "Device health" : fieldName;
  const sizeField = mapSettings.size ? getField(mapSettings.size.stream, mapSettings.size.field) : undefined;
  // A map draws each device where it is: no aggregation or grouping to name.
  const subtitle = effectiveDevice
    ? `${isMap ? colourName : fieldName} · ${effectiveDevice}`
    : isMap
      ? `${colourName}${cohortNote}`
      : `${fieldName} · ${AGGREGATION_LABELS[aggregationShown]}${spec.query.groupBy ? ` by ${spec.query.groupBy}` : ""}${cohortNote}`;
  const subtitleDetail = `${spec.query.stream}.${spec.query.field}${fieldSpec?.description ? ` — ${fieldSpec.description}` : ""}`;

  return (
    <PanelShell
      title={spec.title}
      subtitle={subtitle}
      subtitleDetail={subtitleDetail}
      result={result}
      refreshing={refreshing}
      fill={fill}
      actions={actions}
      ai={spec.meta.createdBy === "ai" ? { prompt: spec.meta.prompt ?? null } : undefined}
      onWidenRange={widen}
      // Only when the scope bar has a region to clear: a panel narrowed by its
      // own cohort would otherwise offer a button that changes nothing.
      onClearFilters={region ? () => setRegion(null) : undefined}
      // Nothing to narrate from: a map has no series and no rows.
      onExplain={isMap ? undefined : explain}
      emptyCopy={isMap ? MAP_EMPTY : undefined}
      explaining={summarising}
      summary={summary}
      onDismissSummary={() => setSummary(null)}
    >
      {({ series, rows, freshness, track }) => {
        // Every registered type renders through the same path — this is what
        // makes "every chart type handles the stale state" mechanically
        // checkable (shared/charts/registry.test.ts) rather than re-proven
        // by hand for each new one.
        const Body = vizDef.Body;
        const outliers = spec.viz === "timeseries" ? computeStats(series, rows, freshness, thresholds).outliers : [];
        return (
          <Body
            series={series}
            rows={rows}
            unit={unit}
            decimals={spec.options.decimals}
            thresholds={thresholds}
            stream={spec.query.stream}
            field={spec.query.field}
            min={fieldSpec?.min ?? 0}
            max={fieldSpec?.max ?? 100}
            onPickDevice={setDevice}
            fill={fill}
            themeKey={`${theme}:${dashView}`}
            outliers={outliers}
            groupBy={spec.query.groupBy}
            freshness={freshness}
            bandMin={bandMinResult.status === "ok" ? bandMinResult.series : undefined}
            bandMax={bandMaxResult.status === "ok" ? bandMaxResult.series : undefined}
            previousRows={previousResult.status === "ok" ? previousResult.rows : undefined}
            extraFields={spec.query.extraFields}
            track={track}
            map={
              isMap
                ? {
                    ...mapQueries,
                    colorBy: mapSettings.colorBy,
                    cluster: mapSettings.cluster,
                    valueLabel: colourName,
                    sizeLabel: sizeField?.label ?? null,
                    scopedDeviceId: effectiveDevice ?? null,
                  }
                : undefined
            }
          />
        );
      }}
    </PanelShell>
  );
}
