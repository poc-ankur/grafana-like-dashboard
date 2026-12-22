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
import { get as idbGet } from "idb-keyval";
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
import { salvageDashboard } from "../domain/salvage";
import { migrate, SCHEMA_VERSION } from "./migrate";
import { persist, saveBackup, STORE_KEY, type Persisted } from "./persistence";
import { seedDashboard } from "./seed";

/**
 * Something the user needs to be told about their saved work. Each kind says
 * what actually happened, so the banner never claims more than the store knows.
 * `backedUp` is false only when the backup itself could not be written, in
 * which case the stored copy is left untouched rather than overwritten.
 */
export type DashboardNotice =
  | { kind: "salvaged"; kept: number; dropped: number; backedUp: boolean }
  | { kind: "reset"; dropped: number; backedUp: boolean }
  | { kind: "edit-rejected" };

interface DashboardState {
  dashboard: Dashboard;
  hydrated: boolean;
  editingPanelId: string | null;
  /** What the user has to be told about their saved work, if anything. */
  notice: DashboardNotice | null;

  hydrate: () => Promise<void>;
  dismissNotice: () => void;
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
      set({ notice: { kind: "edit-rejected" } });
      return;
    }
    // A later good edit clears the "rejected" notice; a notice about the saved
    // copy stays until the user dismisses it.
    set((s) => ({ dashboard: parsed.data, ...extra, notice: s.notice?.kind === "edit-rejected" ? null : s.notice }));
    persist(parsed.data);
  }

  return {
    dashboard: seedDashboard(),
    hydrated: false,
    editingPanelId: null,
    notice: null,

    dismissNotice: () => set({ notice: null }),

    hydrate: async () => {
      try {
        const stored = (await idbGet(STORE_KEY)) as Persisted | undefined;
        if (stored) {
          let migrated: unknown = stored.dashboard;
          try {
            if (stored.version < SCHEMA_VERSION) migrated = migrate(stored.version, stored.dashboard);
          } catch {
            // Damaged beyond what a migration can read (e.g. no dashboard at
            // all): carry on with the raw copy, so it is still backed up.
          }
          const parsed = dashboardSchema.safeParse(migrated);
          if (parsed.success) {
            set({ dashboard: parsed.data, hydrated: true });
            if (stored.version < SCHEMA_VERSION) persist(parsed.data);
            return;
          }
          // A stored dashboard that no longer validates must never just vanish.
          // The original is backed up first; then every panel that is still
          // valid is kept and only the broken ones are set aside. The stored
          // copy is replaced only once the backup is safe.
          console.warn("Stored dashboard failed validation; salvaging what is valid.", parsed.error.issues);
          const backedUp = await saveBackup(stored);
          const { dashboard, kept, dropped } = salvageDashboard(migrated);
          if (dashboard) {
            set({ dashboard, hydrated: true, notice: { kind: "salvaged", kept, dropped, backedUp } });
            if (backedUp) persist(dashboard);
          } else {
            set({ hydrated: true, notice: { kind: "reset", dropped, backedUp } });
            if (backedUp) persist(get().dashboard);
          }
          return;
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
