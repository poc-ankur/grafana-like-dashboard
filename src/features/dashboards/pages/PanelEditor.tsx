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
import { AGGREGATION_LABELS } from "../../../shared/query/labels";
import { isCoordinate, mapOptions, type MapOptions, type PanelSpec } from "../domain/panelSpec";
import { VizPicker } from "./VizPicker";
import { VIZ_REGISTRY } from "../../../shared/charts/registry";
import { Icon } from "../../../shared/ui/Icon";
import { Select } from "../../../shared/ui/Select";

const AGGREGATIONS = ["avg", "min", "max", "sum", "count", "last", "p95"] as const;
const GROUPINGS = ["", "fleet", "region", "model", "firmware", "cohort", "device"] as const;

const field =
  "w-full min-h-[40px] rounded-[var(--radius-control)] border border-line-strong bg-surface px-2.5 text-[13px] text-ink";
const label = "block text-[12px] font-medium text-muted mb-1";

/** The nearest ancestor that scrolls vertically, or null when the window does. */
function scrollParent(el: HTMLElement): HTMLElement | null {
  for (let node = el.parentElement; node && node !== document.body; node = node.parentElement) {
    if (/(auto|scroll)/.test(getComputedStyle(node).overflowY)) return node;
  }
  return null;
}

export function PanelEditor() {
  const editingId = useDashboard((s) => s.editingPanelId);
  const panels = useDashboard((s) => s.dashboard.panels);
  const updatePanel = useDashboard((s) => s.updatePanel);
  const setEditing = useDashboard((s) => s.setEditing);

  const spec = panels.find((p) => p.id === editingId) ?? null;
  const originalRef = useRef<PanelSpec | null>(null);
  const sheetRef = useRef<HTMLDivElement | null>(null);
  const [dirty, setDirty] = useState(false);
  // Below md the editor is a bottom sheet; this grows it to nearly full height
  // for the longer fields. Unused at md and up, where it is a side sheet.
  const [tall, setTall] = useState(false);

  // Snapshot on open so Escape can put it back byte for byte.
  useEffect(() => {
    if (spec && originalRef.current?.id !== spec.id) {
      originalRef.current = structuredClone(spec);
      setDirty(false);
    }
    if (!spec) originalRef.current = null;
  }, [spec]);

  // Focus the first field when the editor opens or moves to another panel. Keyed
  // by the id alone: it must not re-run (and steal focus) on every keystroke,
  // which changes `spec` but not which panel is being edited.
  const specId = spec?.id;
  useEffect(() => {
    if (!specId) return;
    sheetRef.current?.querySelector<HTMLElement>("input,select")?.focus();
  }, [specId]);

  // On a small screen the sheet covers the bottom of the window, so bring the
  // panel being edited into the part still showing above it, just under the
  // sticky scope bar. (Side-sheet layouts reserve their own room instead.)
  useEffect(() => {
    if (!specId || window.matchMedia?.("(min-width: 768px)").matches) return;
    const frame = document.querySelector<HTMLElement>(`[data-panel-id="${specId}"]`);
    if (!frame) return;
    const bar = document.querySelector<HTMLElement>(".sticky")?.offsetHeight ?? 0;
    const behavior = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth";
    // The app scrolls inside its main column, not the window, so scroll whichever
    // ancestor actually scrolls.
    const scroller = scrollParent(frame);
    if (scroller) {
      const offset = frame.getBoundingClientRect().top - scroller.getBoundingClientRect().top;
      scroller.scrollTo({ top: Math.max(scroller.scrollTop + offset - bar - 12, 0), behavior });
    } else {
      window.scrollTo({ top: Math.max(frame.getBoundingClientRect().top + window.scrollY - bar - 12, 0), behavior });
    }
  }, [specId]);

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

  const mapSettings = mapOptions(spec);
  const patchMap = (next: Partial<MapOptions>) => patch({ options: { ...spec.options, map: { ...mapSettings, ...next } } });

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
      className={
        // Below md: a bottom sheet (about half the window, or 92% when grown),
        // so the panel being edited stays visible above it. From md up: the
        // 360px side sheet, with the page keeping clear of it.
        "fixed inset-x-0 bottom-0 z-30 flex flex-col overflow-hidden rounded-t-[var(--radius-panel)] border-t border-line bg-canvas shadow-[0_-8px_24px_rgba(11,11,11,0.12)] " +
        (tall ? "h-[92svh] " : "h-[50svh] ") +
        "md:inset-x-auto md:top-0 md:right-0 md:h-auto md:w-[360px] md:rounded-none md:border-t-0 md:border-l md:shadow-[-8px_0_24px_rgba(11,11,11,0.08)]"
      }
    >
      {/* Header and footer are pinned and only the fields between them scroll: one
          scroll area with a clear edge, and Done/Cancel never scroll out of
          reach. overscroll-contain keeps the end of this list from dragging
          the page behind it, which read as two things scrolling at once. */}
      <div className="flex shrink-0 items-start justify-between gap-2 px-5 pt-5 pb-3">
        <div>
          <h2 className="text-[15px] font-semibold text-ink">Edit panel</h2>
          <p className="mt-0.5 text-[12px] text-muted">Changes show straight away. Press Escape to undo them.</p>
        </div>
        <div className="flex items-center gap-1">
          {/* Only on a small screen, where the sheet can be grown for the longer fields. */}
          <button
            type="button"
            onClick={() => setTall((t) => !t)}
            aria-expanded={tall}
            aria-label={tall ? "Shrink editor" : "Expand editor"}
            className="rounded p-1 text-muted hover:text-ink md:hidden"
          >
            <Icon name={tall ? "caretDown" : "caretUp"} className="text-[14px]" />
          </button>
          <button type="button" onClick={cancel} aria-label="Close editor" className="rounded p-1 text-muted hover:text-ink">
            <Icon name="close" className="text-[14px]" />
          </button>
        </div>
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

      {spec.viz === "map" && (
        <div>
          <label className={label} htmlFor="panel-map-colour">Colour markers by</label>
          <Select
            id="panel-map-colour"
            className="w-full"
            value={mapSettings.colorBy}
            onChange={(e) => {
              const colorBy = e.target.value as "health" | "value";
              const stuck = colorBy === "value" && isCoordinate(spec.query.stream, spec.query.field);
              patch({
                query: stuck ? { ...spec.query, field: "hdop" } : spec.query,
                options: { ...spec.options, map: { ...mapSettings, colorBy } },
              });
            }}
          >
            <option value="health">Device health</option>
            <option value="value">A reading</option>
          </Select>
          <p className="mt-1 text-[12px] leading-snug text-muted">Positions always come from each device's GPS.</p>
        </div>
      )}

      {!(spec.viz === "map" && mapSettings.colorBy === "health") && (
      <>
      <div className="grid grid-cols-2 gap-2.5">
        <div>
          <label className={label} htmlFor="panel-stream">Stream</label>
          <Select
            id="panel-stream"
            className="w-full"
            value={spec.query.stream}
            onChange={(e) => {
              const next = getStream(e.target.value);
              patch({
                query: {
                  ...spec.query,
                  stream: e.target.value,
                  field: next?.fields.find((f) => spec.viz !== "map" || !isCoordinate(next.name, f.key))?.key ?? spec.query.field,
                  extraFields: [],
                  // A platform-computed stream is always a device count.
                  aggregation: next?.derived ? "sum" : spec.query.aggregation,
                },
              });
            }}
          >
            {/* Label only: the stream name is in the topic under Technical details. */}
            {STREAMS.map((s) => (
              <option key={s.name} value={s.name}>{s.label}</option>
            ))}
          </Select>
        </div>
        <div>
          <label className={label} htmlFor="panel-field">Field</label>
          <Select
            id="panel-field"
            className="w-full"
            value={spec.query.field}
            onChange={(e) => patch({ query: { ...spec.query, field: e.target.value } })}
            aria-describedby="panel-field-about"
          >
            {(stream?.fields ?? [])
              .filter((f) => spec.viz !== "map" || !isCoordinate(spec.query.stream, f.key))
              .map((f) => (
                <option key={f.key} value={f.key}>{f.label}{f.unit ? ` (${f.unit})` : ""}</option>
              ))}
          </Select>
        </div>
      </div>
      {/* The plain sentence is for everyone, so it is what the field picker
          announces. Source, interval and MQTT topic help only someone who knows
          Bytebeam's pipeline, so they wait behind a disclosure. */}
      <div className="-mt-1 text-[12px] leading-snug text-muted">
        {fieldSpec?.description && <p id="panel-field-about">{fieldSpec.description}</p>}
        {stream && (
          <details className="mt-1">
            <summary className="w-fit cursor-pointer rounded-sm hover:text-ink">Technical details</summary>
            <p className="mt-1">{stream.description}</p>
            <p className="mt-0.5 break-all font-mono">{stream.derived ? "Computed by the platform." : mqttTopic(stream.name)}</p>
          </details>
        )}
      </div>

      </>
      )}

      {spec.viz === "map" && (
        <>
          <div>
            <label className={label} htmlFor="panel-map-size">Marker size by</label>
            <Select
              id="panel-map-size"
              className="w-full"
              value={mapSettings.size ? `${mapSettings.size.stream}.${mapSettings.size.field}` : ""}
              onChange={(e) => {
                const [s, f] = e.target.value.split(".");
                patchMap({ size: s && f ? { stream: s, field: f } : null });
              }}
            >
              <option value="">Same size for all</option>
              {STREAMS.map((s) => (
                <optgroup key={s.name} label={s.label}>
                  {s.fields.filter((f) => f.kind === "numeric" && s.name !== "gps").map((f) => (
                    <option key={f.key} value={`${s.name}.${f.key}`}>{f.label}{f.unit ? ` (${f.unit})` : ""}</option>
                  ))}
                </optgroup>
              ))}
            </Select>
          </div>
          <label className="flex items-center gap-2 text-[13px] text-ink">
            <input type="checkbox" checked={mapSettings.cluster} onChange={(e) => patchMap({ cluster: e.target.checked })} />
            Group nearby devices
          </label>
        </>
      )}

      {VIZ_REGISTRY[spec.viz].fieldArity !== 1 && (
        <div>
          {VIZ_REGISTRY[spec.viz].fieldArity === 2 ? (
            <>
              <label className={label} htmlFor="panel-extra-field">
                Second field
              </label>
              <Select
                id="panel-extra-field"
                className="w-full"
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
              </Select>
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

      {/* A map draws each device where it is, so there is nothing to aggregate. */}
      {spec.viz !== "map" && (
      <div className="grid grid-cols-2 gap-2.5">
        <div>
          <label className={label} htmlFor="panel-agg">Aggregation</label>
          <Select
            id="panel-agg"
            className="w-full"
            value={stream?.derived ? "sum" : spec.query.aggregation}
            disabled={stream?.derived === true}
            onChange={(e) => patch({ query: { ...spec.query, aggregation: e.target.value as PanelSpec["query"]["aggregation"] } })}
          >
            {AGGREGATIONS.map((a) => (
              <option key={a} value={a}>{AGGREGATION_LABELS[a]}</option>
            ))}
          </Select>
          <p className="mt-1 text-[12px] leading-snug text-muted">
            {stream?.derived ? "Always a device count for this stream." : "Used when showing all devices; ignored for a single device."}
          </p>
        </div>
        <div>
          <label className={label} htmlFor="panel-group">Group by</label>
          <Select
            id="panel-group"
            className="w-full"
            value={spec.query.groupBy ?? ""}
            onChange={(e) =>
              patch({ query: { ...spec.query, groupBy: (e.target.value || null) as PanelSpec["query"]["groupBy"] } })
            }
          >
            {GROUPINGS.map((g) => (
              <option key={g} value={g}>{g === "" ? "none" : g}</option>
            ))}
          </Select>
        </div>
      </div>

      )}

      <div>
        <label className={label} htmlFor="panel-cohort">Cohort</label>
        <Select
          id="panel-cohort"
          className="w-full"
          value={spec.query.cohort ?? ""}
          onChange={(e) => patch({ query: { ...spec.query, cohort: (e.target.value || null) as PanelSpec["query"]["cohort"] } })}
        >
          <option value="">All cohorts</option>
          {COHORTS.map((c) => (
            <option key={c} value={c}>{COHORT_LABELS[c]}</option>
          ))}
        </Select>
        <p className="mt-1 text-[12px] leading-snug text-muted">The rollout group a device belongs to. Pins this panel to one cohort, whatever is picked at the top.</p>
      </div>

      <div>
        <label className={label} htmlFor="panel-scope">Scope</label>
        <Select
          id="panel-scope"
          className="w-full"
          value={spec.query.scope}
          onChange={(e) => patch({ query: { ...spec.query, scope: e.target.value as PanelSpec["query"]["scope"] } })}
        >
          <option value="inherit">Follow the filters at the top</option>
          <option value="fleet">Always all devices</option>
        </Select>
      </div>

      <fieldset className="border-t border-line pt-3">
        <legend className="text-[12px] font-medium text-muted">Thresholds</legend>
        <label className="mt-2 flex items-center gap-2 text-[12px] text-ink">
          <input
            type="checkbox"
            checked={spec.options.useCatalogThresholds}
            onChange={(e) => patch({ options: { ...spec.options, useCatalogThresholds: e.target.checked } })}
          />
          Use the default limits
        </label>

        <div className="mt-2.5 flex flex-col gap-2">
          {spec.options.thresholds.map((t, i) => (
            <div key={i} className="flex items-center gap-2">
              <Select
                aria-label="Level"
                className="w-full max-w-[7rem]"
                value={t.level}
                onChange={(e) => {
                  const next = [...spec.options.thresholds];
                  next[i] = { ...t, level: e.target.value as "warn" | "crit" };
                  patch({ options: { ...spec.options, thresholds: next } });
                }}
              >
                <option value="warn">Warning</option>
                <option value="crit">Critical</option>
              </Select>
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
