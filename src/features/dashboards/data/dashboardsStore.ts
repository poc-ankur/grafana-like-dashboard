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
import { ApiFailure, type ApiError } from "../../../shared/api/apiError";
import { get as readDocument, set as writeDocument } from "../../../shared/storage/workspace";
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
import { putBack, takeOut, type RemovedPanel } from "../domain/removal";
import { salvageDashboard } from "../domain/salvage";
import { mergeLegacy, migrate, SCHEMA_VERSION } from "./migrate";
import { persist, saveBackup, STORE_KEY, type Persisted } from "./persistence";
import { seedById, seedDashboards } from "./seed";

/** Migrate one stored dashboard, tolerating a copy too damaged to migrate. */
function migrateOne(version: number, raw: unknown): unknown {
  try {
    return version < SCHEMA_VERSION ? migrate(version, raw) : raw;
  } catch {
    // Damaged beyond what a migration can read (e.g. no dashboard at all):
    // carry on with the raw copy, so it is still backed up and salvaged.
    return raw;
  }
}

/**
 * Salvage rebuilds a dashboard from its id, name and valid panels only. The
 * project it opens on and its description come back from the stored copy
 * when they are still plain strings, else from the seed with the same id.
 */
function withMeta(salvaged: Dashboard, raw: unknown, seeds: Dashboard[]): Dashboard {
  const stored = (typeof raw === "object" && raw !== null ? raw : {}) as { projectId?: unknown; description?: unknown };
  const seed = seeds.find((d) => d.id === salvaged.id);
  return {
    ...salvaged,
    projectId: typeof stored.projectId === "string" ? stored.projectId : seed?.projectId,
    description: typeof stored.description === "string" ? stored.description : seed?.description,
  };
}

/**
 * Something the user needs to be told about their saved work. Each kind says
 * what actually happened, so the banner never claims more than the store knows.
 * `backedUp` is false only when the backup itself could not be written, in
 * which case the stored copy is left untouched rather than overwritten.
 */
export type DashboardNotice =
  | { kind: "salvaged"; kept: number; dropped: number; backedUp: boolean }
  | { kind: "reset"; dropped: number; backedUp: boolean }
  /** v5: whole dashboards in the saved list could not be read; the rest loaded. */
  | { kind: "dashboards-lost"; count: number; dropped: number; backedUp: boolean }
  | { kind: "edit-rejected" };

/**
 * The last destructive action the user can still take back. A delete remembers
 * the dashboard it came from; a reset remembers the whole dashboard it replaced,
 * or removed when that dashboard had no starting version to go back to.
 */
export type Undoable =
  | { kind: "deleted"; dashboardId: string; removed: RemovedPanel }
  | { kind: "reset"; before: Dashboard; removed: boolean };

/** The guide bot's throwaway copy. While it is open nothing is written. */
export const PRACTICE_ID = "practice";

interface DashboardState {
  /** The active dashboard. */
  dashboard: Dashboard;
  dashboards: Dashboard[];
  activeId: string;
  hydrated: boolean;
  /** The saved dashboards could not be read. Nothing is shown or saved. */
  loadFailed: boolean;
  /** Why, when it was the request that failed. */
  loadError: ApiError | null;
  editingPanelId: string | null;
  /** What the user has to be told about their saved work, if anything. */
  notice: DashboardNotice | null;
  /** What UndoToast offers to take back, if anything. */
  undoable: Undoable | null;
  /** What to put back when practice ends; null when not practising. */
  practice: { dashboards: Dashboard[]; activeId: string } | null;
  startPractice: () => void;
  endPractice: () => void;

  hydrate: () => Promise<void>;
  /** Adds dashboards kept by an earlier, browser-only version. Rejects if they could not
   *  be saved; resolves to false if some of them could not be read. */
  importDashboards: (stored: Persisted) => Promise<boolean>;
  dismissNotice: () => void;
  addPanel: (spec: PanelSpec) => void;
  updatePanel: (id: string, patch: Partial<PanelSpec>) => void;
  /** Returns what restorePanel needs to undo it, or null if nothing was deleted. */
  removePanel: (id: string) => RemovedPanel | null;
  /** removePanel for the panel menu: also offers the undo on the page. The
   *  assistant calls removePanel itself and offers its own in the conversation. */
  deletePanel: (id: string) => void;
  undo: () => void;
  dismissUndo: () => void;
  /** Puts a deleted panel back on the active dashboard. False if it could not. */
  restorePanel: (removed: RemovedPanel) => boolean;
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

/** Reads a stored copy of any version: what loads, and what had to be set aside. */
function readStored(stored: Persisted) {
  const seeds = seedDashboards();
  // v5 keeps a list; v1–v4 kept one dashboard, folded into the list.
  const raws: unknown[] = Array.isArray(stored.dashboards) ? stored.dashboards : stored.dashboard !== undefined ? [stored.dashboard] : [];
  const legacy = !Array.isArray(stored.dashboards);

  // Each dashboard is read on its own, so one damaged dashboard never
  // takes the others with it. A damaged one is salvaged the same way a
  // single dashboard always was: valid panels kept, broken ones set
  // aside, the original backed up before anything is overwritten.
  const loaded: Dashboard[] = [];
  let kept = 0;
  let dropped = 0;
  let damaged = false;
  let lostCount = 0;
  for (const raw of raws) {
    const migrated = migrateOne(stored.version, raw);
    const parsed = dashboardSchema.safeParse(migrated);
    if (parsed.success) {
      loaded.push(parsed.data);
      continue;
    }
    damaged = true;
    console.warn("A stored dashboard failed validation; salvaging what is valid.", parsed.error.issues);
    const salvage = salvageDashboard(migrated);
    dropped += salvage.dropped;
    if (salvage.dashboard) {
      kept += salvage.kept;
      loaded.push(withMeta(salvage.dashboard, migrated, seeds));
    } else {
      lostCount++;
    }
  }

  let list: Dashboard[];
  if (legacy) {
    list = loaded[0] ? mergeLegacy(loaded[0], seeds) : seeds;
  } else {
    list = loaded;
    // Seeds the user has never had (added in a later release) appear too.
    for (const seed of seeds) if (!list.some((d) => d.id === seed.id)) list.push(seed);
  }
  const activeId = legacy ? (loaded[0]?.id ?? seeds[0]!.id) : stored.activeId;
  const active = list.find((d) => d.id === activeId) ?? list[0]!;
  return { list, activeId: active.id, active, legacy, damaged, kept, dropped, lostCount };
}

export const useDashboard = create<DashboardState>((set, get) => {
  /** The account has no saved copy yet, so this browser's old one may replace the starters. */
  let neverSaved = false;

  /** Every write of the user's work goes through here, so practice cannot save. */
  function save(list: Dashboard[], activeId: string): void {
    if (get().practice) return;
    neverSaved = false;
    persist(list, activeId);
  }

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
    const { dashboards } = get();
    const exists = dashboards.some((d) => d.id === parsed.data.id);
    const nextList = exists ? dashboards.map((d) => (d.id === parsed.data.id ? parsed.data : d)) : [...dashboards, parsed.data];
    set((s) => ({
      dashboard: parsed.data,
      dashboards: nextList,
      activeId: parsed.data.id,
      ...extra,
      notice: s.notice?.kind === "edit-rejected" ? null : s.notice,
      // Putting back a whole dashboard would throw away this edit, so a reset
      // can be undone only until the next one. A deleted panel goes back among
      // whatever is there now, so its offer outlives edits to its dashboard.
      undoable: s.undoable?.kind === "deleted" && s.undoable.dashboardId === parsed.data.id ? s.undoable : null,
    }));
    save(nextList, parsed.data.id);
  }

  /** Puts a stored copy on screen, backing it up first if any of it was damaged. */
  async function adopt(stored: Persisted): Promise<void> {
    const { list, active, legacy, damaged, kept, dropped, lostCount } = readStored(stored);
    if (!damaged) {
      set({ dashboards: list, dashboard: active, activeId: active.id, hydrated: true });
      if (stored.version < SCHEMA_VERSION) persist(list, active.id);
      return;
    }
    // The stored copy is replaced only once the backup is safe.
    const backedUp = await saveBackup(stored);
    // A single saved dashboard (v1–v4) keeps its original wording; in a
    // list, a dashboard that could not be read at all is named as such,
    // because the others loaded and "we started a fresh one" would be false.
    const notice: DashboardNotice = legacy
      ? lostCount > 0
        ? { kind: "reset", dropped, backedUp }
        : { kind: "salvaged", kept, dropped, backedUp }
      : lostCount > 0
        ? { kind: "dashboards-lost", count: lostCount, dropped, backedUp }
        : { kind: "salvaged", kept, dropped, backedUp };
    set({ dashboards: list, dashboard: active, activeId: active.id, hydrated: true, notice });
    if (backedUp) persist(list, active.id);
  }

  const initial = seedDashboards();
  return {
    dashboard: initial[0]!,
    dashboards: initial,
    activeId: initial[0]!.id,
    hydrated: false,
    loadFailed: false,
    loadError: null,
    editingPanelId: null,
    notice: null,
    undoable: null,
    practice: null,

    startPractice: () => {
      const { practice, dashboards, activeId, dashboard } = get();
      if (practice) return;
      const name = `${dashboard.name.slice(0, 60)} (practice)`;
      const copy: Dashboard = { ...dashboard, id: PRACTICE_ID, name };
      set({ practice: { dashboards, activeId }, dashboards: [...dashboards, copy], dashboard: copy, activeId: PRACTICE_ID, editingPanelId: null, undoable: null });
    },

    endPractice: () => {
      const { practice } = get();
      if (!practice) return;
      const dashboard = practice.dashboards.find((d) => d.id === practice.activeId) ?? practice.dashboards[0]!;
      set({ practice: null, dashboards: practice.dashboards, activeId: dashboard.id, dashboard, editingPanelId: null, undoable: null });
    },

    dismissUndo: () => set({ undoable: null }),

    undo: () => {
      const { undoable, restorePanel } = get();
      if (!undoable) return;
      if (undoable.kind === "deleted") restorePanel(undoable.removed);
      else commit(undoable.before, { editingPanelId: null });
      set({ undoable: null });
    },

    deletePanel: (id) => {
      const removed = get().removePanel(id);
      if (removed) set({ undoable: { kind: "deleted", dashboardId: get().activeId, removed } });
    },

    dismissNotice: () => set({ notice: null }),

    hydrate: async () => {
      set({ loadFailed: false, loadError: null });
      let stored: Persisted | undefined;
      try {
        stored = (await readDocument(STORE_KEY)) as Persisted | undefined;
      } catch (error) {
        // Nothing is shown in its place: a starter board here would look like
        // the user's work had gone, and the next edit would try to save it.
        set({ loadFailed: true, loadError: error instanceof ApiFailure ? error.error : null });
        return;
      }
      try {
        if (stored) await adopt(stored);
        else {
          // The starter boards already on screen stand, with their panel ids.
          neverSaved = true;
          set({ hydrated: true });
        }
      } catch (error) {
        console.warn("The saved dashboards could not be opened.", error);
        set({ loadFailed: true });
      }
    },

    importDashboards: async (stored) => {
      const incoming = readStored(stored);
      const list = [...get().dashboards];
      for (const board of incoming.list) {
        const same = list.findIndex((d) => d.id === board.id);
        if (same < 0) list.push(board);
        else if (neverSaved) list[same] = board;
        // Both have been edited: keep the two, rather than choose for the user.
        else {
          const copy = dashboardSchema.safeParse({ ...board, id: `${board.id}-browser`, name: `${board.name} (from this browser)` });
          if (copy.success && !list.some((d) => d.id === copy.data.id)) list.push(copy.data);
        }
      }
      const active = list.find((d) => d.id === incoming.activeId) ?? list[0]!;
      await writeDocument(STORE_KEY, { version: SCHEMA_VERSION, dashboards: list, activeId: active.id }, { hold: false });
      neverSaved = false;
      set({ dashboards: list, dashboard: active, activeId: active.id, undoable: null, editingPanelId: null });
      return !incoming.damaged;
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
      // one view (hideFromView, below; ADR 0002). Each view closes its own gap.
      const { dashboard } = get();
      const out = takeOut(dashboard.panels, id);
      if (!out) return null;
      commit({ ...dashboard, panels: out.panels }, { editingPanelId: null });
      return get().dashboard.panels.some((p) => p.id === id) ? null : out.removed;
    },

    restorePanel: (removed) => {
      const { dashboard } = get();
      commit({ ...dashboard, panels: putBack(dashboard.panels, removed) });
      return get().dashboard.panels.some((p) => p.id === removed.spec.id);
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
      if (id !== PRACTICE_ID) get().endPractice();
      const next = get().dashboards.find((d) => d.id === id);
      if (!next) return;
      set({ dashboard: next, activeId: id, editingPanelId: null, undoable: null });
      save(get().dashboards, id);
    },

    // Restores the active dashboard to its seed. A dashboard with no seed (the
    // stress test is the only one today) has nothing to restore, so reset
    // takes it away and opens Fleet Overview as the user left it. Falling back
    // to the Fleet Overview *seed* instead would overwrite the user's
    // customised overview, because the two share the id "default".
    resetToSeed: () => {
      get().endPractice();
      const { activeId, dashboards, dashboard: before } = get();
      const seed = seedById(activeId);
      if (seed) {
        commit(seed, { editingPanelId: null });
        set({ undoable: { kind: "reset", before, removed: false } });
        return;
      }
      const remaining = dashboards.filter((d) => d.id !== activeId);
      const next = remaining.find((d) => d.id === "default") ?? remaining[0] ?? seedDashboards()[0]!;
      const list = remaining.length > 0 ? remaining : [next];
      set({ dashboards: list, dashboard: next, activeId: next.id, editingPanelId: null, undoable: { kind: "reset", before, removed: true } });
      save(list, next.id);
    },

    /** 24 panels, for measuring the performance budget rather than asserting it. */
    loadStressDashboard: () => {
      get().endPractice();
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
