/**
 * PanelModal — one panel, expanded.
 *
 * The same `Panel` the grid renders, with the same query and the same six
 * states, given the room to be read: a large centred dialog with a details
 * column beside it (what it queries, its limits, what scope it is reading, how
 * fresh the data is). It is a view of the panel, never a copy: close it and
 * nothing has changed.
 *
 * Accessibility is the point of the details here: a real `role="dialog"` with
 * `aria-modal`, focus moved in on open, Tab kept inside, Escape / the close
 * button / a click on the backdrop all dismiss it, and focus goes back to the
 * button that opened it. It is rendered inline (not in a portal) so it stays
 * inside the page's `data-dash-view` scope and keeps its view's palette.
 */

import { useCallback, useEffect, useRef, useState } from "react";
import { Panel } from "./Panel";
import { Icon } from "../../../shared/ui/Icon";
import { VIZ_LABELS } from "../../../shared/charts/registry";
import { VIZ_HELP } from "../../../shared/charts/vizHelp";
import { effectiveThresholds, unitFor, type PanelSpec } from "../domain/panelSpec";
import { LEVEL_FILL } from "../../../shared/charts/types/helpers";
import { reportingLevel } from "../domain/orbitChrome";
import { useScope } from "../../../shared/scope/scopeStore";
import { ago, formatValue } from "../../../shared/time";
import type { Freshness, QueryResult } from "../../../shared/query/types";
import { COHORT_LABELS, getFleet } from "../../../shared/catalog/fleet";
import { getField, getStream } from "../../../shared/catalog/streams";
import { AGGREGATION_LABELS } from "../../../shared/query/labels";

/** All the details column needs from the panel's result — kept this small so
 *  that reporting it upward can be change-guarded (see `onResult` below). */
interface ResultSummary {
  status: QueryResult["status"];
  freshness: Freshness | null;
}

const FOCUSABLE = 'button, [href], input, select, textarea, [tabindex]:not([tabindex="-1"])';

function Row({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="flex items-baseline justify-between gap-3 py-1.5 text-[13px]">
      <dt className="shrink-0 text-muted">{label}</dt>
      <dd className="min-w-0 truncate text-right font-mono text-ink">{children}</dd>
    </div>
  );
}

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="border-t border-line pt-3 first:border-t-0 first:pt-0">
      <h3 className="mb-1 text-[12px] font-semibold uppercase tracking-wide text-muted">{title}</h3>
      <dl>{children}</dl>
    </section>
  );
}

function Details({ spec, result }: { spec: PanelSpec; result: ResultSummary | null }) {
  // Selectors, not the whole store: the live ticker bumps `tick` every few
  // seconds, and this dialog does not read it.
  const fleetId = useScope((s) => s.fleetId);
  const deviceId = useScope((s) => s.deviceId);
  const region = useScope((s) => s.region);
  const range = useScope((s) => s.range);
  const unit = unitFor(spec);
  const thresholds = effectiveThresholds(spec);
  const fresh = result?.freshness ?? null;
  const pctReporting = fresh && fresh.totalCount > 0 ? (100 * (fresh.totalCount - fresh.staleCount)) / fresh.totalCount : null;

  return (
    <div className="flex flex-col gap-4">
      <section>
        <h3 className="mb-1 text-[12px] font-semibold uppercase tracking-wide text-muted">How to read this chart</h3>
        <p className="py-1 text-[13px] leading-relaxed text-ink">{VIZ_HELP[spec.viz]}</p>
      </section>

      <Section title="What it shows">
        <Row label="Chart">{VIZ_LABELS[spec.viz]}</Row>
        <Row label="Stream">{getStream(spec.query.stream)?.label ?? spec.query.stream}</Row>
        <Row label="Field">{[spec.query.field, ...spec.query.extraFields].map((key) => getField(spec.query.stream, key)?.label ?? key).join(", ")}</Row>
        {/* The aggregation actually applied: a platform-computed stream is always summed. */}
        {spec.viz !== "map" && <Row label="Aggregation">{AGGREGATION_LABELS[getStream(spec.query.stream)?.derived ? "sum" : spec.query.aggregation]}</Row>}
        {spec.query.groupBy && <Row label="Grouped by">{spec.query.groupBy}</Row>}
        {/* A panel pinned to a cohort reads only that cohort, whatever the scope bar says — say so. */}
        <Row label="Cohort">{spec.query.cohort ? COHORT_LABELS[spec.query.cohort] : "all cohorts"}</Row>
      </Section>

      <Section title="Limits">
        {thresholds.length === 0 ? (
          <p className="py-1.5 text-[13px] text-muted">No limits defined for this field.</p>
        ) : (
          thresholds
            .slice()
            .sort((a, b) => a.value - b.value)
            .map((t) => (
              <Row key={`${t.level}-${t.value}`} label={t.level === "crit" ? "Critical above" : "Warning above"}>
                <span className="inline-flex items-center gap-1.5">
                  <span aria-hidden="true" className="size-2 rounded-full" style={{ background: LEVEL_FILL[t.level] }} />
                  {formatValue(t.value, unit ?? undefined, spec.options.decimals)}
                </span>
              </Row>
            ))
        )}
      </Section>

      <Section title="Reading now">
        <Row label="Project">{getFleet(fleetId)?.name ?? fleetId}</Row>
        <Row label="Device">{deviceId ?? "all devices"}</Row>
        <Row label="Region">{region ?? "all"}</Row>
        <Row label="Range">{range}</Row>
      </Section>

      <Section title="Freshness">
        {fresh ? (
          <>
            <Row label="Last reading">{ago(fresh.lastAt)}</Row>
            <Row label="Expected every">{fresh.expectedEverySec}s</Row>
            <Row label="Not reporting">
              <span style={{ color: fresh.staleCount > 0 && pctReporting !== null ? (reportingLevel(pctReporting) === "crit" ? "var(--color-crit-ink)" : "var(--color-warn-ink)") : undefined }}>
                {fresh.staleCount} of {fresh.totalCount}
              </span>
            </Row>
          </>
        ) : (
          <p className="py-1.5 text-[13px] text-muted">
            {result === null || result.status === "loading" ? "Loading…" : "No readings to describe."}
          </p>
        )}
      </Section>

      <Section title="Origin">
        <Row label="Created by">{spec.meta.createdBy === "ai" ? "AI, from a prompt" : spec.meta.createdBy}</Row>
        {spec.meta.createdBy === "ai" && spec.meta.prompt && <Row label="Prompt">“{spec.meta.prompt}”</Row>}
      </Section>
    </div>
  );
}

export function PanelModal({ spec, onClose, opener }: { spec: PanelSpec; onClose: () => void; opener: HTMLElement | null }) {
  const dialogRef = useRef<HTMLDivElement | null>(null);
  const closeRef = useRef<HTMLButtonElement | null>(null);
  const [result, setResult] = useState<ResultSummary | null>(null);
  // The panel reports a result on every render of its query; only a real change
  // may touch state, or reporting up would re-render the panel that reports it.
  const onResult = useCallback((r: QueryResult) => {
    const next: ResultSummary = { status: r.status, freshness: r.status === "ok" ? r.freshness : null };
    setResult((prev) => (prev && JSON.stringify(prev) === JSON.stringify(next) ? prev : next));
  }, []);

  // Focus in on open; back to the opener on close.
  useEffect(() => {
    closeRef.current?.focus();
    return () => opener?.focus();
  }, [opener]);

  const onKeyDown = (event: React.KeyboardEvent) => {
    if (event.key === "Escape") {
      event.stopPropagation();
      onClose();
      return;
    }
    if (event.key !== "Tab") return;
    const items = Array.from(dialogRef.current?.querySelectorAll<HTMLElement>(FOCUSABLE) ?? []).filter((el) => !el.hasAttribute("disabled"));
    if (items.length === 0) return;
    const first = items[0]!;
    const last = items.at(-1)!;
    if (event.shiftKey && document.activeElement === first) {
      event.preventDefault();
      last.focus();
    } else if (!event.shiftKey && document.activeElement === last) {
      event.preventDefault();
      first.focus();
    }
  };

  return (
    <div
      className="pm-backdrop fixed inset-0 z-40 flex items-center justify-center bg-black/55 p-4"
      onMouseDown={(event) => {
        // Only a press on the backdrop itself closes it — not a drag that ends there.
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-label={`${spec.title}, expanded view`}
        onKeyDown={onKeyDown}
        className="pm-dialog relative flex h-[min(760px,90vh)] w-[min(1180px,96vw)] flex-col overflow-hidden rounded-[var(--radius-panel)] border border-line bg-canvas text-ink shadow-[0_24px_64px_rgba(0,0,0,0.35)] md:flex-row"
      >
        <div className="min-h-[320px] min-w-0 flex-1 p-4 pr-3">
          <Panel spec={spec} fill urgent onResult={onResult} onLeave={onClose} />
        </div>
        <aside
          aria-label="Panel details"
          className="max-h-[40%] w-full shrink-0 overflow-y-auto border-t border-line bg-surface p-5 md:max-h-none md:w-[300px] md:border-t-0 md:border-l"
        >
          <button
            ref={closeRef}
            type="button"
            onClick={onClose}
            aria-label="Close expanded view"
            className="mb-4 ml-auto flex min-h-[34px] items-center gap-2 rounded-full border border-line-strong px-3.5 text-[13px] text-ink hover:bg-sunken"
          >
            <Icon name="compress" className="text-[12px]" />
            Minimize
          </button>
          <Details spec={spec} result={result} />
        </aside>
      </div>
    </div>
  );
}
