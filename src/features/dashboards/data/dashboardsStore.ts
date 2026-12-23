/**
 * Dashboard store.
 *
 * Panels live here and are persisted to IndexedDB with an explicit schema
 * version and a migration function. localStorage would have been one line, but
 * it has a 5MB ceiling and no migration story — and a dashboard tool whose
 * saved layouts break on the next release is worse than one that never saved.
 *
 * Telemetry is never persisted; only the panel definitions are.
 *
 * Since v5 the store holds several dashboards (the Bytebeam-style seeds plus
 * whatever the user builds), one of them active. `dashboard` is always the
 * active one, so every component that reads `s.dashboard` keeps working and
 * every mutator still edits exactly one dashboard.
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
import { seedById, seedDashboards } from "./seeds";

const STORE_KEY = "byteprism.dashboard";
export const SCHEMA_VERSION = 5;

/** v5: every dashboard, plus which one is open. */
interface Persisted {
  version: number;
  dashboards?: unknown[];
  activeId?: string;
  /** v1–v4 stored exactly one dashboard under this key. */
  dashboard?: unknown;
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

  if (from < 5) {
    // v5 adds query.cohort (a per-panel rollout-cohort filter) and "cohort" as
    // a groupBy value. Every existing panel is explicitly unfiltered, so it
    // reads exactly what it read before. The groupBy enum only widened, so no
    // stored value needs rewriting.
    const d = current as { panels?: Array<Record<string, unknown>> };
    for (const panel of d.panels ?? []) {
      const query = panel.query as Record<string, unknown> | undefined;
      if (query && query.cohort === undefined) query.cohort = null;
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


interface DashboardState {
  /** The active dashboard. */
  dashboard: Dashboard;
  dashboards: Dashboard[];
  activeId: string;
  /**
   * Stored dashboards that failed validation on load. They are not shown — a
   * dashboard that does not parse cannot be rendered safely — but they are
   * written back with every save, so the next save does not quietly delete
   * them: a later release, or a person, may still be able to recover them.
   */
  unreadable: unknown[];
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
  /** Open another dashboard. Unknown ids are ignored. */
  selectDashboard: (id: string) => void;
  resetToSeed: () => void;
  loadStressDashboard: () => void;
}

function persist(dashboards: Dashboard[], activeId: string, unreadable: unknown[]): void {
  const payload: Persisted = { version: SCHEMA_VERSION, dashboards: [...dashboards, ...unreadable], activeId };
  // Persistence is best-effort. A private window with IndexedDB disabled
  // should still be able to use the dashboard for the session — and where
  // IndexedDB is missing outright, idb-keyval throws synchronously rather than
  // rejecting, so both paths are caught. Uncaught, that throw aborted the
  // caller midway: switching dashboards never reached the project switch.
  try {
    void idbSet(STORE_KEY, payload).catch(() => {});
  } catch {
    // As above.
  }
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
    const { dashboards } = get();
    const exists = dashboards.some((d) => d.id === parsed.data.id);
    const nextList = exists ? dashboards.map((d) => (d.id === parsed.data.id ? parsed.data : d)) : [...dashboards, parsed.data];
    set({ dashboard: parsed.data, dashboards: nextList, activeId: parsed.data.id, ...extra });
    persist(nextList, parsed.data.id, get().unreadable);
  }

  const initial = seedDashboards();
  return {
    dashboard: initial[0]!,
    dashboards: initial,
    activeId: initial[0]!.id,
    unreadable: [],
    hydrated: false,
    editingPanelId: null,

    hydrate: async () => {
      const unreadable: unknown[] = [];
      try {
        const stored = (await idbGet(STORE_KEY)) as Persisted | undefined;
        if (stored && Array.isArray(stored.dashboards)) {
          // One bad dashboard must not take the others with it: each is
          // parsed on its own, and one that fails is skipped (its seed, if it
          // has one, takes its place below).
          const parsed: Dashboard[] = [];
          for (const raw of stored.dashboards) {
            const migrated = stored.version < SCHEMA_VERSION ? migrate(stored.version, raw) : raw;
            const one = dashboardSchema.safeParse(migrated);
            if (one.success) parsed.push(one.data);
            else {
              // Kept in its migrated form, so it is not migrated twice next time.
              unreadable.push(migrated);
              console.warn("A stored dashboard failed validation; it is hidden but kept in storage.", one.error.issues);
            }
          }
          // Seeds the user has never had (added in a later release) appear too.
          for (const seed of seedDashboards()) if (!parsed.some((d) => d.id === seed.id)) parsed.push(seed);
          const active = parsed.find((d) => d.id === stored.activeId) ?? parsed[0]!;
          set({ dashboards: parsed, dashboard: active, activeId: active.id, unreadable, hydrated: true });
          if (stored.version < SCHEMA_VERSION) persist(parsed, active.id, unreadable);
          return;
        }
        if (stored && stored.dashboard !== undefined) {
          const migrated = migrate(stored.version, stored.dashboard);
          const parsed = dashboardSchema.safeParse(migrated);
          if (parsed.success) {
            const list = mergeLegacy(parsed.data, seedDashboards());
            const active = list.find((d) => d.id === parsed.data.id)!;
            set({ dashboards: list, dashboard: active, activeId: active.id, unreadable, hydrated: true });
            persist(list, active.id, unreadable);
            return;
          }
          // A stored dashboard that no longer validates is not silently dropped
          // on the floor — the seeds are shown, it is kept in storage, and the
          // user is told.
          unreadable.push(migrated);
          console.warn("Stored dashboard failed validation; showing the seeds and keeping it in storage.", parsed.error.issues);
        }
      } catch {
        // Ignore and fall through to the seed.
      }
      set({ hydrated: true, unreadable });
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

    selectDashboard: (id) => {
      const next = get().dashboards.find((d) => d.id === id);
      if (!next) return;
      set({ dashboard: next, activeId: id, editingPanelId: null });
      persist(get().dashboards, id, get().unreadable);
    },

    // Restores the active dashboard to its seed. A dashboard with no seed (the
    // stress test is the only one today) has nothing to restore, so reset
    // takes it away and opens Fleet Overview as the user left it. Falling back
    // to the Fleet Overview *seed* instead would overwrite the user's
    // customised overview, because the two share the id "default".
    resetToSeed: () => {
      const { activeId, dashboards } = get();
      const seed = seedById(activeId);
      if (seed) {
        commit(seed, { editingPanelId: null });
        return;
      }
      const remaining = dashboards.filter((d) => d.id !== activeId);
      const next = remaining.find((d) => d.id === "default") ?? remaining[0] ?? seedDashboards()[0]!;
      const list = remaining.length > 0 ? remaining : [next];
      set({ dashboards: list, dashboard: next, activeId: next.id, editingPanelId: null });
      persist(list, next.id, get().unreadable);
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
