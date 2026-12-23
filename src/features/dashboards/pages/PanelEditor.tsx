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
import { STREAMS, getField, getStream, mqttTopic } from "../../../shared/catalog/streams";
import { COHORT_LABELS, COHORTS } from "../../../shared/catalog/fleet";
import { VIZ_LABELS, VIZ_TYPES, type PanelSpec, type VizType } from "../domain/panelSpec";
import { VIZ_REGISTRY } from "../../../shared/charts/registry";
import { Icon } from "../../../shared/ui/Icon";

const AGGREGATIONS = ["avg", "min", "max", "sum", "count", "last", "p95"] as const;
const GROUPINGS = ["", "fleet", "region", "model", "firmware", "cohort", "device"] as const;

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
  const fieldSpec = getField(spec.query.stream, spec.query.field);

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
      className="fixed top-0 right-0 bottom-0 z-30 flex w-[min(360px,90vw)] flex-col gap-4 overflow-y-auto border-l border-line bg-canvas p-5 shadow-[-8px_0_24px_rgba(11,11,11,0.08)]"
    >
      <div className="flex items-start justify-between gap-2">
        <div>
          <h2 className="text-[15px] font-semibold text-ink">Edit panel</h2>
          <p className="mt-0.5 text-[12px] text-muted">Changes apply live. Escape restores.</p>
        </div>
        <button type="button" onClick={cancel} aria-label="Close editor" className="rounded p-1 text-muted hover:text-ink">
          <Icon name="close" className="text-[14px]" />
        </button>
      </div>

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

      <div>
        <label className={label} htmlFor="panel-viz">Visualization</label>
        <select
          id="panel-viz"
          className={field}
          value={spec.viz}
          onChange={(e) => patch({ viz: e.target.value as VizType })}
        >
          {VIZ_TYPES.map((v) => (
            <option key={v} value={v}>{VIZ_LABELS[v]}</option>
          ))}
        </select>
      </div>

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
                query: {
                  ...spec.query,
                  stream: e.target.value,
                  field: next?.fields[0]?.key ?? spec.query.field,
                  extraFields: [],
                  // A platform-computed stream is always a device count.
                  aggregation: next?.derived ? "sum" : spec.query.aggregation,
                },
              });
            }}
          >
            {/* Label first for the fleet operator, the stream name after it
                for the firmware engineer who knows it by its MQTT topic. */}
            {STREAMS.map((s) => (
              <option key={s.name} value={s.name}>{s.label} · {s.name}</option>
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
            aria-describedby="panel-field-about"
          >
            {(stream?.fields ?? []).map((f) => (
              <option key={f.key} value={f.key}>{f.label}{f.unit ? ` (${f.unit})` : ""}</option>
            ))}
          </select>
        </div>
      </div>
      <div id="panel-field-about" className="-mt-1 text-[12px] leading-snug text-muted">
        {fieldSpec?.description && <p>{fieldSpec.description}</p>}
        {stream && (
          <p className="mt-0.5">
            {stream.description}{" "}
            <span className="font-mono">{stream.derived ? "Computed by the platform." : mqttTopic(stream.name)}</span>
          </p>
        )}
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
            value={stream?.derived ? "sum" : spec.query.aggregation}
            disabled={stream?.derived === true}
            onChange={(e) => patch({ query: { ...spec.query, aggregation: e.target.value as PanelSpec["query"]["aggregation"] } })}
          >
            {AGGREGATIONS.map((a) => (
              <option key={a} value={a}>{a}</option>
            ))}
          </select>
          <p className="mt-1 text-[12px] leading-snug text-muted">
            {stream?.derived ? "Always a device count for this stream." : "Used in fleet scope; ignored for a single device."}
          </p>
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
        <label className={label} htmlFor="panel-cohort">Cohort</label>
        <select
          id="panel-cohort"
          className={field}
          value={spec.query.cohort ?? ""}
          onChange={(e) => patch({ query: { ...spec.query, cohort: (e.target.value || null) as PanelSpec["query"]["cohort"] } })}
        >
          <option value="">All cohorts</option>
          {COHORTS.map((c) => (
            <option key={c} value={c}>{COHORT_LABELS[c]}</option>
          ))}
        </select>
        <p className="mt-1 text-[12px] leading-snug text-muted">Rollout cohort, a device metadata tag. Pins this panel to one cohort whatever the scope bar says.</p>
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

      <div className="mt-auto flex gap-2 border-t border-line pt-3">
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
