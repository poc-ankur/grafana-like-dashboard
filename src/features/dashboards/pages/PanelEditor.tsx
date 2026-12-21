/**
 * Panel editor.
 *
 * A side sheet, not a full-page takeover: the panel stays on screen and
 * updates live as the fields change, so the edit is judged against the real
 * chart rather than a preview of one. Escape restores the panel exactly as it
 * was; Enter keeps the change.
 */

import { useEffect, useRef, useState } from "react";
import { useDashboard } from "../data/dashboardsStore";
import { STREAMS, getStream } from "../../../shared/catalog/streams";
import type { PanelSpec } from "../domain/panelSpec";
import { VizPicker } from "./VizPicker";
import { VIZ_REGISTRY } from "../../../shared/charts/registry";
import { Icon } from "../../../shared/ui/Icon";

const AGGREGATIONS = ["avg", "min", "max", "sum", "count", "last", "p95"] as const;
const GROUPINGS = ["", "fleet", "region", "model", "firmware", "device"] as const;

const field =
  "w-full min-h-[40px] rounded-[var(--radius-control)] border border-line-strong bg-surface px-2.5 text-[13px] text-ink";
const label = "block text-[12px] font-medium text-muted mb-1";

export function PanelEditor() {
  const editingId = useDashboard((s) => s.editingPanelId);
  const panels = useDashboard((s) => s.dashboard.panels);
  const updatePanel = useDashboard((s) => s.updatePanel);
  const setEditing = useDashboard((s) => s.setEditing);

  const spec = panels.find((p) => p.id === editingId) ?? null;
  const originalRef = useRef<PanelSpec | null>(null);
  const sheetRef = useRef<HTMLDivElement | null>(null);
  const [dirty, setDirty] = useState(false);

  // Snapshot on open so Escape can put it back byte for byte.
  useEffect(() => {
    if (spec && originalRef.current?.id !== spec.id) {
      originalRef.current = structuredClone(spec);
      setDirty(false);
    }
    if (!spec) originalRef.current = null;
  }, [spec]);

  useEffect(() => {
    if (!spec) return;
    sheetRef.current?.querySelector<HTMLElement>("input,select")?.focus();
  }, [spec?.id]);

  if (!spec) return null;

  const patch = (next: Partial<PanelSpec>) => {
    setDirty(true);
    updatePanel(spec.id, next);
  };

  const cancel = () => {
    const original = originalRef.current;
    if (original && dirty) updatePanel(spec.id, original);
    setEditing(null);
  };

  const apply = () => setEditing(null);

  const stream = getStream(spec.query.stream);

  return (
    <div
      ref={sheetRef}
      role="dialog"
      aria-label={`Edit ${spec.title}`}
      aria-modal="false"
      onKeyDown={(event) => {
        if (event.key === "Escape") {
          event.stopPropagation();
          cancel();
        }
        if (event.key === "Enter" && (event.target as HTMLElement).tagName !== "TEXTAREA") {
          event.preventDefault();
          apply();
        }
      }}
      className="fixed top-0 right-0 bottom-0 z-30 flex w-[min(360px,90vw)] flex-col overflow-hidden border-l border-line bg-canvas shadow-[-8px_0_24px_rgba(11,11,11,0.08)]"
    >
      {/* Header and footer are pinned and only the fields between them scroll: one
          scroll area with a clear edge, and Done/Cancel never scroll out of
          reach. overscroll-contain keeps the end of this list from dragging
          the page behind it, which read as two things scrolling at once. */}
      <div className="flex shrink-0 items-start justify-between gap-2 px-5 pt-5 pb-3">
        <div>
          <h2 className="text-[15px] font-semibold text-ink">Edit panel</h2>
          <p className="mt-0.5 text-[12px] text-muted">Changes apply live. Escape restores.</p>
        </div>
        <button type="button" onClick={cancel} aria-label="Close editor" className="rounded p-1 text-muted hover:text-ink">
          <Icon name="close" className="text-[14px]" />
        </button>
      </div>

      <div className="flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto overscroll-contain px-5 pt-1 pb-4 [scrollbar-width:thin]">
      {spec.meta.createdBy === "ai" && spec.meta.prompt && (
        <div className="rounded-[8px] bg-accent-weak p-2.5">
          <p className="text-[12px] font-medium text-ink">Created from a prompt</p>
          <p className="mt-1 font-mono text-[12px] leading-relaxed text-muted">“{spec.meta.prompt}”</p>
        </div>
      )}

      <div>
        <label className={label} htmlFor="panel-title">Title</label>
        <input id="panel-title" className={field} value={spec.title} onChange={(e) => patch({ title: e.target.value })} />
      </div>

      <VizPicker key={spec.id} value={spec.viz} onChange={(viz) => patch({ viz })} />

      <div className="grid grid-cols-2 gap-2.5">
        <div>
          <label className={label} htmlFor="panel-stream">Stream</label>
          <select
            id="panel-stream"
            className={field}
            value={spec.query.stream}
            onChange={(e) => {
              const next = getStream(e.target.value);
              patch({
                query: { ...spec.query, stream: e.target.value, field: next?.fields[0]?.key ?? spec.query.field, extraFields: [] },
              });
            }}
          >
            {STREAMS.map((s) => (
              <option key={s.name} value={s.name}>{s.label}</option>
            ))}
          </select>
        </div>
        <div>
          <label className={label} htmlFor="panel-field">Field</label>
          <select
            id="panel-field"
            className={field}
            value={spec.query.field}
            onChange={(e) => patch({ query: { ...spec.query, field: e.target.value } })}
          >
            {(stream?.fields ?? []).map((f) => (
              <option key={f.key} value={f.key}>{f.label}</option>
            ))}
          </select>
        </div>
      </div>

      {VIZ_REGISTRY[spec.viz].fieldArity !== 1 && (
        <div>
          {VIZ_REGISTRY[spec.viz].fieldArity === 2 ? (
            <>
              <label className={label} htmlFor="panel-extra-field">
                Second field
              </label>
              <select
                id="panel-extra-field"
                className={field}
                value={spec.query.extraFields[0] ?? ""}
                onChange={(e) => patch({ query: { ...spec.query, extraFields: e.target.value ? [e.target.value] : [] } })}
              >
                <option value="">Pick a field…</option>
                {(stream?.fields ?? [])
                  .filter((f) => f.kind !== "text" && f.key !== spec.query.field)
                  .map((f) => (
                    <option key={f.key} value={f.key}>
                      {f.label}
                    </option>
                  ))}
              </select>
            </>
          ) : (
            <>
              <label className={label} htmlFor="panel-extra-fields">
                Additional fields (pick at least 2)
              </label>
              <select
                id="panel-extra-fields"
                multiple
                className={field + " h-auto"}
                value={spec.query.extraFields}
                onChange={(e) =>
                  patch({
                    query: { ...spec.query, extraFields: [...e.target.selectedOptions].map((o) => o.value) },
                  })
                }
              >
                {(stream?.fields ?? [])
                  .filter((f) => f.kind !== "text" && f.key !== spec.query.field)
                  .map((f) => (
                    <option key={f.key} value={f.key}>
                      {f.label}
                    </option>
                  ))}
              </select>
            </>
          )}
        </div>
      )}

      <div className="grid grid-cols-2 gap-2.5">
        <div>
          <label className={label} htmlFor="panel-agg">Aggregation</label>
          <select
            id="panel-agg"
            className={field}
            value={spec.query.aggregation}
            onChange={(e) => patch({ query: { ...spec.query, aggregation: e.target.value as PanelSpec["query"]["aggregation"] } })}
          >
            {AGGREGATIONS.map((a) => (
              <option key={a} value={a}>{a}</option>
            ))}
          </select>
          <p className="mt-1 text-[12px] leading-snug text-muted">Used in fleet scope; ignored for a single device.</p>
        </div>
        <div>
          <label className={label} htmlFor="panel-group">Group by</label>
          <select
            id="panel-group"
            className={field}
            value={spec.query.groupBy ?? ""}
            onChange={(e) =>
              patch({ query: { ...spec.query, groupBy: (e.target.value || null) as PanelSpec["query"]["groupBy"] } })
            }
          >
            {GROUPINGS.map((g) => (
              <option key={g} value={g}>{g === "" ? "none" : g}</option>
            ))}
          </select>
        </div>
      </div>

      <div>
        <label className={label} htmlFor="panel-scope">Scope</label>
        <select
          id="panel-scope"
          className={field}
          value={spec.query.scope}
          onChange={(e) => patch({ query: { ...spec.query, scope: e.target.value as PanelSpec["query"]["scope"] } })}
        >
          <option value="inherit">Follow the scope bar</option>
          <option value="fleet">Always fleet</option>
        </select>
      </div>

      <fieldset className="border-t border-line pt-3">
        <legend className="text-[12px] font-medium text-muted">Thresholds</legend>
        <label className="mt-2 flex items-center gap-2 text-[12px] text-ink">
          <input
            type="checkbox"
            checked={spec.options.useCatalogThresholds}
            onChange={(e) => patch({ options: { ...spec.options, useCatalogThresholds: e.target.checked } })}
          />
          Use the stream's defaults
        </label>

        <div className="mt-2.5 flex flex-col gap-2">
          {spec.options.thresholds.map((t, i) => (
            <div key={i} className="flex items-center gap-2">
              <select
                aria-label="Level"
                className={field + " max-w-[7rem]"}
                value={t.level}
                onChange={(e) => {
                  const next = [...spec.options.thresholds];
                  next[i] = { ...t, level: e.target.value as "warn" | "crit" };
                  patch({ options: { ...spec.options, thresholds: next } });
                }}
              >
                <option value="warn">warn</option>
                <option value="crit">crit</option>
              </select>
              <input
                aria-label="Threshold value"
                type="number"
                className={field}
                value={t.value}
                onChange={(e) => {
                  const next = [...spec.options.thresholds];
                  next[i] = { ...t, value: Number(e.target.value) };
                  patch({ options: { ...spec.options, thresholds: next } });
                }}
              />
              <button
                type="button"
                aria-label="Remove threshold"
                className="rounded p-1 text-muted hover:text-crit-ink"
                onClick={() =>
                  patch({ options: { ...spec.options, thresholds: spec.options.thresholds.filter((_, j) => j !== i) } })
                }
              >
                ×
              </button>
            </div>
          ))}
          <button
            type="button"
            className="min-h-[36px] self-start rounded-[var(--radius-control)] border border-line-strong px-2.5 text-[12px] text-ink"
            onClick={() =>
              patch({ options: { ...spec.options, thresholds: [...spec.options.thresholds, { value: 0, level: "warn" }] } })
            }
          >
            Add threshold
          </button>
        </div>
      </fieldset>
      </div>

      <div className="flex shrink-0 gap-2 border-t border-line px-5 py-3">
        <button
          type="button"
          onClick={apply}
          className="min-h-[40px] flex-1 rounded-[var(--radius-control)] bg-accent px-3 text-[13px] font-medium text-accent-ink"
        >
          Done
        </button>
        <button
          type="button"
          onClick={cancel}
          className="min-h-[40px] rounded-[var(--radius-control)] border border-line-strong px-3 text-[13px] text-ink"
        >
          Cancel
        </button>
      </div>
    </div>
  );
}
