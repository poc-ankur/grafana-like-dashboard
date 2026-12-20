/**
 * Dashboard store.
 *
 * Panels live here and are persisted to IndexedDB with an explicit schema
 * version and a migration function. localStorage would have been one line, but
 * it has a 5MB ceiling and no migration story — and a dashboard tool whose
 * saved layouts break on the next release is worse than one that never saved.
 *
 * Telemetry is never persisted; only the panel definitions are.
 */

import { create } from "zustand";
import { get as idbGet, set as idbSet } from "idb-keyval";
import {
  dashboardSchema,
  DASH_VIEWS,
  makePanel,
  newPanelId,
  type Dashboard,
  type DashView,
  type PanelLayout,
  type PanelSpec,
} from "../domain/panelSpec";
import { compact, findSlot, type Box } from "../domain/gridEngine";

const STORE_KEY = "byteprism.dashboard";
export const SCHEMA_VERSION = 4;

interface Persisted {
  version: number;
  dashboard: unknown;
}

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

function seedDashboard(): Dashboard {
  const panels: PanelSpec[] = [
    makePanel({
      title: "Pack temperature · max cell",
      viz: "timeseries",
      stream: "battery",
      field: "cell_temp_max_c",
      aggregation: "max",
      layout: { x: 0, y: 0, w: 6, h: 7 },
      createdBy: "seed",
    }),
    makePanel({
      title: "Fleet SOC",
      viz: "stat",
      stream: "battery",
      field: "soc_pct",
      aggregation: "avg",
      layout: { x: 6, y: 0, w: 3, h: 6 },
      createdBy: "seed",
    }),
    makePanel({
      title: "Cell temperature",
      viz: "gauge",
      stream: "battery",
      field: "cell_temp_max_c",
      aggregation: "max",
      layout: { x: 9, y: 0, w: 3, h: 6 },
      createdBy: "seed",
    }),
    makePanel({
      title: "Motor temperature by model",
      viz: "bar",
      stream: "motor",
      field: "motor_temp_c",
      aggregation: "avg",
      groupBy: "model",
      layout: { x: 6, y: 6, w: 6, h: 6 },
      createdBy: "seed",
    }),
    makePanel({
      title: "Vehicle mode",
      viz: "stateTimeline",
      stream: "vehicle",
      field: "mode",
      aggregation: "last",
      layout: { x: 0, y: 7, w: 6, h: 5 },
      createdBy: "seed",
    }),
    makePanel({
      title: "Devices by last reading",
      viz: "table",
      stream: "battery",
      field: "soc_pct",
      aggregation: "last",
      layout: { x: 0, y: 12, w: 7, h: 8 },
      createdBy: "seed",
    }),
    makePanel({
      title: "SOC distribution",
      viz: "histogram",
      stream: "battery",
      field: "soc_pct",
      aggregation: "last",
      layout: { x: 7, y: 12, w: 5, h: 8 },
      createdBy: "seed",
    }),
    // The next seven exist to give Orbit's own layout (docs/ui-revamp-plan.md
    // §10) the chart variety its reference mock has — every one reuses an
    // existing, already-tested chart type, never a new component, and every
    // field is a real stream the catalog already carries.
    makePanel({
      title: "Charging activity",
      viz: "bar",
      stream: "charging",
      field: "energy_kwh",
      aggregation: "count",
      layout: { x: 0, y: 20, w: 6, h: 6 },
      createdBy: "seed",
    }),
    makePanel({
      title: "Log severity",
      viz: "stateTimeline",
      stream: "logs",
      field: "level",
      aggregation: "last",
      layout: { x: 6, y: 20, w: 6, h: 6 },
      createdBy: "seed",
    }),
    makePanel({
      title: "Fleet GPS",
      viz: "geoScatter",
      stream: "gps",
      field: "lat",
      extraFields: ["lon"],
      aggregation: "last",
      layout: { x: 0, y: 26, w: 4, h: 7 },
      createdBy: "seed",
    }),
    makePanel({
      title: "State of health",
      viz: "gauge",
      stream: "battery",
      field: "soh_pct",
      aggregation: "avg",
      layout: { x: 4, y: 26, w: 4, h: 7 },
      createdBy: "seed",
    }),
    makePanel({
      title: "Motor temperature spread",
      viz: "heatmap",
      stream: "motor",
      field: "motor_temp_c",
      aggregation: "avg",
      layout: { x: 8, y: 26, w: 4, h: 7 },
      createdBy: "seed",
    }),
    makePanel({
      title: "Fleet health mix",
      viz: "donut",
      stream: "battery",
      field: "soc_pct",
      aggregation: "last",
      layout: { x: 0, y: 33, w: 6, h: 7 },
      createdBy: "seed",
    }),
    makePanel({
      title: "Energy delivered by model",
      viz: "treemap",
      stream: "charging",
      field: "energy_kwh",
      aggregation: "last",
      groupBy: "model",
      layout: { x: 6, y: 33, w: 6, h: 7 },
      createdBy: "seed",
    }),
    // Added for the Board/Ledger/Topology mock-fidelity pass: every chart type
    // the Prism Board mock shows, on real fleet fields. Positions come from
    // VIEW_LAYOUTS below; the `layout` here is only a fallback.
    makePanel({
      title: "Pack temperature by model",
      viz: "timeseries",
      stream: "battery",
      field: "cell_temp_max_c",
      aggregation: "max",
      groupBy: "model",
      layout: { x: 0, y: 40, w: 8, h: 8 },
      createdBy: "seed",
    }),
    makePanel({
      title: "Charging energy per bucket",
      viz: "rangeBars",
      stream: "charging",
      field: "energy_kwh",
      aggregation: "avg",
      layout: { x: 0, y: 40, w: 4, h: 6 },
      createdBy: "seed",
    }),
    makePanel({
      title: "Pack voltage",
      viz: "stat",
      stream: "battery",
      field: "pack_voltage_v",
      aggregation: "avg",
      layout: { x: 0, y: 40, w: 4, h: 6 },
      createdBy: "seed",
    }),
    makePanel({
      title: "Peak cell temperature",
      viz: "stat",
      stream: "battery",
      field: "cell_temp_max_c",
      aggregation: "max",
      layout: { x: 0, y: 40, w: 4, h: 6 },
      createdBy: "seed",
    }),
    makePanel({
      title: "Average speed",
      viz: "stat",
      stream: "vehicle",
      field: "speed_kmph",
      aggregation: "avg",
      layout: { x: 0, y: 40, w: 4, h: 6 },
      createdBy: "seed",
    }),
    makePanel({
      title: "Motor temperature",
      viz: "stat",
      stream: "motor",
      field: "motor_temp_c",
      aggregation: "avg",
      layout: { x: 0, y: 40, w: 4, h: 6 },
      createdBy: "seed",
    }),
    makePanel({
      title: "Controller temperature",
      viz: "stat",
      stream: "motor",
      field: "controller_temp_c",
      aggregation: "max",
      layout: { x: 0, y: 40, w: 4, h: 6 },
      createdBy: "seed",
    }),
    makePanel({
      title: "Device health funnel",
      viz: "funnel",
      stream: "battery",
      field: "soc_pct",
      aggregation: "last",
      layout: { x: 0, y: 40, w: 4, h: 6 },
      createdBy: "seed",
    }),
    makePanel({
      title: "Motor temperature spread by model",
      viz: "boxPlot",
      stream: "motor",
      field: "motor_temp_c",
      aggregation: "last",
      groupBy: "model",
      layout: { x: 0, y: 40, w: 4, h: 6 },
      createdBy: "seed",
    }),
    makePanel({
      title: "Speed vs regen",
      viz: "bubbleScatter",
      stream: "vehicle",
      field: "speed_kmph",
      extraFields: ["regen_power_w"],
      aggregation: "last",
      layout: { x: 0, y: 40, w: 4, h: 6 },
      createdBy: "seed",
    }),
    makePanel({
      title: "Fleet signals",
      viz: "radar",
      stream: "motor",
      field: "rpm",
      extraFields: ["torque_nm","motor_temp_c","controller_temp_c"],
      aggregation: "last",
      layout: { x: 0, y: 40, w: 4, h: 6 },
      createdBy: "seed",
    }),
    makePanel({
      title: "Energy bridge",
      viz: "energyBridge",
      stream: "charging",
      field: "energy_kwh",
      aggregation: "last",
      layout: { x: 0, y: 40, w: 4, h: 6 },
      createdBy: "seed",
    }),
    makePanel({
      title: "Motor temperature range",
      viz: "rangeBars",
      stream: "motor",
      field: "motor_temp_c",
      aggregation: "avg",
      groupBy: "model",
      layout: { x: 0, y: 40, w: 4, h: 6 },
      createdBy: "seed",
    }),
    makePanel({
      title: "Fault calendar",
      viz: "calendar",
      stream: "battery",
      field: "cell_temp_max_c",
      aggregation: "max",
      layout: { x: 0, y: 40, w: 4, h: 6 },
      createdBy: "seed",
    }),
    makePanel({
      title: "Reporting uptime",
      viz: "uptimeStrip",
      stream: "device_shadow",
      field: "online",
      aggregation: "avg",
      layout: { x: 0, y: 40, w: 4, h: 6 },
      createdBy: "seed",
    }),
    makePanel({
      title: "Controller temperature by model",
      viz: "bar",
      stream: "motor",
      field: "controller_temp_c",
      aggregation: "avg",
      groupBy: "model",
      layout: { x: 0, y: 40, w: 4, h: 6 },
      createdBy: "seed",
    }),
    makePanel({
      title: "Pack temperature by hour",
      viz: "heatmap",
      stream: "battery",
      field: "cell_temp_max_c",
      aggregation: "avg",
      layout: { x: 0, y: 40, w: 4, h: 6 },
      createdBy: "seed",
    }),
  ];

  // Orbit's own arrangement (docs/ui-revamp-plan.md §10, Ember Orbit): a
  // denser, more varied rhythm than Board's column-major grid, matching the
  // reference mock's row structure — hero-adjacent duo, a wide table beside
  // a timeline, a trio of compact panels, a wide-plus-narrow pair, then a
  // closing pair. Every other view keeps the single `layout` each panel was
  // given above; only Orbit's own slot differs (ADR 0002 — one box per view).
  // One arrangement per view (ADR 0002 — one box per view). A view listed
  // here shows exactly its titled panels; any panel it omits has no slot in
  // that view (null), which is what lets four mocks with four different
  // panel sets share one dashboard of panels.
  const VIEW_LAYOUTS: Record<DashView, Record<string, PanelLayout>> = {
    orbit: {
      "Charging activity": { x: 0, y: 0, w: 6, h: 6 },
      "Pack temperature · max cell": { x: 6, y: 0, w: 6, h: 6 },
      "Devices by last reading": { x: 0, y: 6, w: 7, h: 7 },
      "Log severity": { x: 7, y: 6, w: 5, h: 7 },
      "Fleet GPS": { x: 0, y: 13, w: 4, h: 7 },
      "Cell temperature": { x: 4, y: 13, w: 4, h: 7 },
      "State of health": { x: 8, y: 13, w: 4, h: 7 },
      "Motor temperature spread": { x: 0, y: 20, w: 8, h: 6 },
      "Fleet health mix": { x: 8, y: 20, w: 4, h: 6 },
      "Motor temperature by model": { x: 0, y: 26, w: 4, h: 7 },
      "Energy delivered by model": { x: 4, y: 26, w: 4, h: 7 },
      "Fleet SOC": { x: 8, y: 26, w: 4, h: 7 },
      "Vehicle mode": { x: 0, y: 33, w: 6, h: 5 },
      "SOC distribution": { x: 6, y: 33, w: 6, h: 5 },
    },
    // Volt Ledger: the hero chart is chrome (it reads the tracked timeseries,
    // so one is placed below as its editable twin); a calm trio, then a wide table.
    ledger: {
      "Pack temperature by hour": { x: 0, y: 0, w: 6, h: 7 },
      "Controller temperature by model": { x: 6, y: 0, w: 6, h: 7 },
      "Pack temperature · max cell": { x: 0, y: 7, w: 6, h: 8 },
      "SOC distribution": { x: 6, y: 7, w: 6, h: 8 },
      "Devices by last reading": { x: 0, y: 15, w: 12, h: 8 },
    },
    // Paper Topology: the KPI strip and service map are chrome; below them logs
    // beside a distribution heatmap, then the device table.
    topology: {
      "Log severity": { x: 0, y: 0, w: 7, h: 7 },
      "Motor temperature spread": { x: 7, y: 0, w: 5, h: 7 },
      "Devices by last reading": { x: 0, y: 7, w: 12, h: 8 },
    },
    // Prism Board: the whole chart gallery on one page.
    board: {
      "Fleet SOC": { x: 0, y: 0, w: 2, h: 5 },
      "Pack voltage": { x: 2, y: 0, w: 2, h: 5 },
      "Peak cell temperature": { x: 4, y: 0, w: 2, h: 5 },
      "Average speed": { x: 6, y: 0, w: 2, h: 5 },
      "Motor temperature": { x: 8, y: 0, w: 2, h: 5 },
      "Controller temperature": { x: 10, y: 0, w: 2, h: 5 },
      "Pack temperature by model": { x: 0, y: 5, w: 8, h: 8 },
      "State of health": { x: 8, y: 5, w: 4, h: 8 },
      "Charging energy per bucket": { x: 0, y: 13, w: 4, h: 7 },
      "Fleet health mix": { x: 4, y: 13, w: 4, h: 7 },
      "Motor temperature spread": { x: 8, y: 13, w: 4, h: 7 },
      "Fleet GPS": { x: 0, y: 20, w: 5, h: 8 },
      "Energy delivered by model": { x: 5, y: 20, w: 4, h: 8 },
      "Device health funnel": { x: 9, y: 20, w: 3, h: 8 },
      "Vehicle mode": { x: 0, y: 28, w: 4, h: 7 },
      "SOC distribution": { x: 4, y: 28, w: 4, h: 7 },
      "Motor temperature spread by model": { x: 8, y: 28, w: 4, h: 7 },
      "Speed vs regen": { x: 0, y: 35, w: 4, h: 7 },
      "Fleet signals": { x: 4, y: 35, w: 4, h: 7 },
      "Energy bridge": { x: 8, y: 35, w: 4, h: 7 },
      "Devices by last reading": { x: 0, y: 42, w: 7, h: 8 },
      "Motor temperature range": { x: 7, y: 42, w: 5, h: 8 },
      "Fault calendar": { x: 0, y: 50, w: 5, h: 6 },
      "Controller temperature by model": { x: 5, y: 50, w: 4, h: 6 },
      "Reporting uptime": { x: 9, y: 50, w: 3, h: 6 },
    },
  };
  for (const panel of panels) {
    for (const view of DASH_VIEWS) {
      panel.layouts[view] = VIEW_LAYOUTS[view][panel.title] ?? null;
    }
  }

  return { id: "default", name: "Fleet overview", panels };
}

interface DashboardState {
  dashboard: Dashboard;
  hydrated: boolean;
  editingPanelId: string | null;

  hydrate: () => Promise<void>;
  addPanel: (spec: PanelSpec) => void;
  updatePanel: (id: string, patch: Partial<PanelSpec>) => void;
  removePanel: (id: string) => void;
  duplicatePanel: (id: string) => void;
  setLayouts: (view: DashView, boxes: Box[]) => void;
  hideFromView: (id: string, view: DashView) => void;
  showInView: (id: string, view: DashView) => void;
  setEditing: (id: string | null) => void;
  resetToSeed: () => void;
  loadStressDashboard: () => void;
}

function persist(dashboard: Dashboard): void {
  const payload: Persisted = { version: SCHEMA_VERSION, dashboard };
  void idbSet(STORE_KEY, payload).catch(() => {
    // Persistence is best-effort. A private window with IndexedDB disabled
    // should still be able to use the dashboard for the session.
  });
}

export const useDashboard = create<DashboardState>((set, get) => {
  /**
   * The single write path every mutator funnels through. A dashboard that
   * fails `dashboardSchema` must never reach state or storage: if it did, the
   * *next* `hydrate()` would fail to parse it back and replace the whole
   * saved dashboard with the seed — one bad edit (an emptied title, a resize
   * past the schema's own height cap) would silently destroy every other
   * panel the user has. Rejected edits are a no-op rather than a crash;
   * giving the editor a visible "this can't be saved" message is a follow-up
   * (see docs/playbooks/qa.md's G5), not something this guard does on its own.
   */
  function commit(next: Dashboard, extra?: Partial<Pick<DashboardState, "editingPanelId">>): void {
    const parsed = dashboardSchema.safeParse(next);
    if (!parsed.success) {
      console.warn("Rejected a dashboard edit that would not validate; nothing was changed or saved.", parsed.error.issues);
      return;
    }
    set({ dashboard: parsed.data, ...extra });
    persist(parsed.data);
  }

  return {
    dashboard: seedDashboard(),
    hydrated: false,
    editingPanelId: null,

    hydrate: async () => {
      try {
        const stored = (await idbGet(STORE_KEY)) as Persisted | undefined;
        if (stored) {
          const migrated = stored.version < SCHEMA_VERSION ? migrate(stored.version, stored.dashboard) : stored.dashboard;
          const parsed = dashboardSchema.safeParse(migrated);
          if (parsed.success) {
            set({ dashboard: parsed.data, hydrated: true });
            if (stored.version < SCHEMA_VERSION) persist(parsed.data);
            return;
          }
          // A stored dashboard that no longer validates is not silently dropped
          // on the floor — it is replaced by the seed and the user is told.
          console.warn("Stored dashboard failed validation; falling back to the seed.", parsed.error.issues);
        }
      } catch {
        // Ignore and fall through to the seed.
      }
      set({ hydrated: true });
    },

    addPanel: (spec) => {
      const { dashboard } = get();
      // Slotted into every view independently, so a new panel is visible
      // everywhere by default (ADR 0002) — hiding it from a view is always a
      // deliberate action, never a side effect of adding it somewhere else.
      const layouts = Object.fromEntries(
        DASH_VIEWS.map((view) => {
          const existing: Box[] = dashboard.panels
            .map((p) => (p.layouts[view] ? { id: p.id, ...p.layouts[view]! } : null))
            .filter((b): b is Box => b !== null);
          const hint: PanelLayout = spec.layouts[view] ?? spec.layouts.board ?? { x: 0, y: 0, w: 6, h: 7 };
          const slot = findSlot(existing, hint.w, hint.h);
          return [view, { ...hint, ...slot }];
        }),
      ) as Record<DashView, PanelLayout>;
      const placed: PanelSpec = { ...spec, layouts };
      commit({ ...dashboard, panels: [...dashboard.panels, placed] });
    },

    updatePanel: (id, patch) => {
      const { dashboard } = get();
      commit({
        ...dashboard,
        panels: dashboard.panels.map((p) => (p.id === id ? { ...p, ...patch, id: p.id } : p)),
      });
    },

    removePanel: (id) => {
      // Deletes the panel everywhere at once — distinct from hiding it from
      // one view (setting that view's layout to null), which is a future,
      // separate action (ADR 0002). Each remaining view's own panels are
      // compacted independently to close the gap it left there.
      const { dashboard } = get();
      const remaining = dashboard.panels.filter((p) => p.id !== id);
      const compactedByView = Object.fromEntries(
        DASH_VIEWS.map((view) => {
          const boxes: Box[] = remaining
            .map((p) => (p.layouts[view] ? { id: p.id, ...p.layouts[view]! } : null))
            .filter((b): b is Box => b !== null);
          return [view, compact(boxes)];
        }),
      ) as Record<DashView, Box[]>;
      commit(
        {
          ...dashboard,
          panels: remaining.map((p) => {
            const layouts = { ...p.layouts };
            for (const view of DASH_VIEWS) {
              if (layouts[view] === null) continue;
              const box = compactedByView[view].find((b) => b.id === p.id);
              if (box) layouts[view] = { x: box.x, y: box.y, w: box.w, h: box.h };
            }
            return { ...p, layouts };
          }),
        },
        { editingPanelId: null },
      );
    },

    duplicatePanel: (id) => {
      const { dashboard, addPanel } = get();
      const source = dashboard.panels.find((p) => p.id === id);
      if (!source) return;
      // Clamp rather than rely on commit()'s rejection: a title near the
      // schema's 80-character cap should still produce a visible duplicate, not
      // a click that silently does nothing.
      const suffix = " (copy)";
      const title =
        source.title.length + suffix.length > 80 ? `${source.title.slice(0, 80 - suffix.length)}${suffix}` : `${source.title}${suffix}`;
      addPanel({ ...source, id: newPanelId(), title });
    },

    // A drag or resize in one view must never move the panel in another
    // (ADR 0002), so this only ever touches `layouts[view]`.
    setLayouts: (view, boxes) => {
      const { dashboard } = get();
      commit({
        ...dashboard,
        panels: dashboard.panels.map((p) => {
          const box = boxes.find((b) => b.id === p.id);
          return box ? { ...p, layouts: { ...p.layouts, [view]: { x: box.x, y: box.y, w: box.w, h: box.h } } } : p;
        }),
      });
    },

    // Hides a panel from one view without deleting it — distinct from
    // removePanel, which deletes everywhere at once (ADR 0002). The panel
    // keeps its query, options and identity, and its layout in every other
    // view; this view's remaining panels are compacted to close the gap.
    // Wired to the panel menu in P9, once all four views existed to give a
    // user somewhere else to find a hidden panel again (showInView, below).
    hideFromView: (id, view) => {
      const { dashboard } = get();
      const target = dashboard.panels.find((p) => p.id === id);
      if (!target || target.layouts[view] === null) return;
      const boxes: Box[] = dashboard.panels
        .filter((p) => p.id !== id)
        .map((p) => (p.layouts[view] ? { id: p.id, ...p.layouts[view]! } : null))
        .filter((b): b is Box => b !== null);
      const compacted = compact(boxes);
      commit({
        ...dashboard,
        panels: dashboard.panels.map((p) => {
          if (p.id === id) return { ...p, layouts: { ...p.layouts, [view]: null } };
          const box = compacted.find((b) => b.id === p.id);
          return box ? { ...p, layouts: { ...p.layouts, [view]: { x: box.x, y: box.y, w: box.w, h: box.h } } } : p;
        }),
      });
    },

    // hideFromView's undo: slots the panel back into this one view, the same
    // way addPanel slots a brand-new panel into every view at once. The
    // panel's position in every other view is untouched either way.
    showInView: (id, view) => {
      const { dashboard } = get();
      const target = dashboard.panels.find((p) => p.id === id);
      if (!target || target.layouts[view] !== null) return;
      const existing: Box[] = dashboard.panels
        .map((p) => (p.layouts[view] ? { id: p.id, ...p.layouts[view]! } : null))
        .filter((b): b is Box => b !== null);
      const hint: PanelLayout = target.layouts.board ?? { x: 0, y: 0, w: 6, h: 7 };
      const slot = findSlot(existing, hint.w, hint.h);
      commit({
        ...dashboard,
        panels: dashboard.panels.map((p) => (p.id === id ? { ...p, layouts: { ...p.layouts, [view]: { ...hint, ...slot } } } : p)),
      });
    },

    setEditing: (id) => set({ editingPanelId: id }),

    resetToSeed: () => {
      commit(seedDashboard(), { editingPanelId: null });
    },

    /** 24 panels, for measuring the performance budget rather than asserting it. */
    loadStressDashboard: () => {
      const fields: Array<[string, string, PanelSpec["viz"]]> = [
        ["battery", "cell_temp_max_c", "timeseries"],
        ["battery", "soc_pct", "timeseries"],
        ["battery", "pack_voltage_v", "timeseries"],
        ["motor", "motor_temp_c", "timeseries"],
        ["motor", "rpm", "timeseries"],
        ["vehicle", "speed_kmph", "timeseries"],
        ["battery", "soh_pct", "stat"],
        ["battery", "pack_current_a", "gauge"],
      ];
      const panels: PanelSpec[] = [];
      for (let i = 0; i < 24; i++) {
        const [stream, field, viz] = fields[i % fields.length]!;
        panels.push(
          makePanel({
            title: `${field} #${i + 1}`,
            viz,
            stream,
            field,
            aggregation: "avg",
            layout: { x: (i % 4) * 3, y: Math.floor(i / 4) * 5, w: 3, h: 5 },
            createdBy: "seed",
          }),
        );
      }
      const next: Dashboard = { id: "stress", name: "24-panel stress test", panels };
      commit(next, { editingPanelId: null });
    },
  };
});
