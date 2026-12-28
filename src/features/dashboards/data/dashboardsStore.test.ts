/**
 * Dashboard store mutators.
 *
 * The one invariant worth protecting here: nothing that fails `dashboardSchema`
 * ever reaches state or IndexedDB. Before this file, an invalid edit (an
 * emptied title, a resize past the schema's own cap, a too-long duplicate
 * title) persisted anyway — and the *next* `hydrate()` would fail to parse it
 * back and silently replace the whole saved dashboard with the seed, losing
 * every other panel the user had. idb-keyval is mocked so these tests assert
 * on what actually gets written, not just on in-memory state.
 */

import { beforeEach, describe, expect, it, onTestFinished, vi } from "vitest";

const store: Record<string, unknown> = {};
vi.mock("../../../shared/storage/workspace", async (importOriginal) => ({ ...(await importOriginal()), 
  get: vi.fn((key: string) => Promise.resolve(store[key])),
  set: vi.fn((key: string, value: unknown) => {
    store[key] = value;
    return Promise.resolve();
  }),
}));

const { useDashboard } = await import("./dashboardsStore");
const { SCHEMA_VERSION } = await import("./migrate");
const { dashboardSchema, makePanel, readableMin } = await import("../domain/panelSpec");
const { seedDashboards } = await import("./seed");
const { handle } = await import("../../../../api/_lib/engine/query");
const { buildPanelRequest } = await import("../domain/panelQuery");
const { getFleet } = await import("../../../shared/catalog/fleet");

function freshDashboard() {
  return useDashboard.getState().dashboard;
}

beforeEach(() => {
  for (const key of Object.keys(store)) delete store[key];
  useDashboard.getState().resetToSeed();
});

describe("invalid edits are rejected, not persisted", () => {
  it("updatePanel: clearing a title does not corrupt state or storage", async () => {
    const before = freshDashboard();
    const target = before.panels[0]!;

    useDashboard.getState().updatePanel(target.id, { title: "" });

    // Nothing changed in memory...
    expect(freshDashboard()).toEqual(before);
    // ...and nothing invalid reached storage either.
    await vi.waitFor(() => {
      const persisted = store["byteprism.dashboard"] as { version: number; dashboards: unknown[] } | undefined;
      expect(persisted).toBeDefined();
      expect(persisted!.dashboards.length).toBeGreaterThan(0);
      for (const d of persisted!.dashboards) expect(dashboardSchema.safeParse(d).success).toBe(true);
    });
  });

  it("updatePanel: a title over 80 characters is rejected the same way", () => {
    const before = freshDashboard();
    const target = before.panels[0]!;
    useDashboard.getState().updatePanel(target.id, { title: "x".repeat(81) });
    expect(freshDashboard()).toEqual(before);
  });

  it("setLayouts: a height past the schema's own cap (16) is rejected", () => {
    const before = freshDashboard();
    const target = before.panels.find((p) => p.layouts.board)!;
    const board = target.layouts.board!;
    useDashboard.getState().setLayouts('board', [{ id: target.id, x: board.x, y: board.y, w: board.w, h: 17 }]);
    expect(freshDashboard()).toEqual(before);
  });

  it("a rejected edit really would have broken hydrate() if it had been persisted", async () => {
    // This is the mechanism, spelled out: confirm the *invalid* dashboard
    // this test tried to commit would indeed fail dashboardSchema, so the
    // guard above is protecting against a real, not hypothetical, failure.
    const before = freshDashboard();
    const invalid = { ...before, panels: before.panels.map((p, i) => (i === 0 ? { ...p, title: "" } : p)) };
    expect(dashboardSchema.safeParse(invalid).success).toBe(false);
  });

  it("duplicatePanel: a near-the-limit title is clamped, not silently dropped", () => {
    const before = freshDashboard();
    const target = before.panels[0]!;
    useDashboard.getState().updatePanel(target.id, { title: "x".repeat(75) });
    useDashboard.getState().duplicatePanel(target.id);

    const after = freshDashboard();
    expect(after.panels.length).toBe(before.panels.length + 1);
    const copy = after.panels.at(-1)!;
    expect(copy.title.length).toBeLessThanOrEqual(80);
    expect(copy.title.endsWith(" (copy)")).toBe(true);
    expect(dashboardSchema.safeParse(after).success).toBe(true);
  });
});

describe("setLayouts is scoped to one view (ADR 0002)", () => {
  it("moving a panel in orbit leaves its board layout untouched", () => {
    const before = freshDashboard();
    const target = before.panels[0]!;
    const orbitBefore = target.layouts.orbit!;
    const boardBefore = target.layouts.board!;

    useDashboard.getState().setLayouts("orbit", [{ id: target.id, x: orbitBefore.x + 1, y: orbitBefore.y, w: orbitBefore.w, h: orbitBefore.h }]);

    const after = freshDashboard().panels.find((p) => p.id === target.id)!;
    expect(after.layouts.orbit).toEqual({ ...orbitBefore, x: orbitBefore.x + 1 });
    expect(after.layouts.board).toEqual(boardBefore);
  });
});

describe("hideFromView (ADR 0002)", () => {
  it("sets only that view's layout to null, leaving the panel's other views and its query untouched", () => {
    const before = freshDashboard();
    const target = before.panels[0]!;
    const boardBefore = target.layouts.board!;

    useDashboard.getState().hideFromView(target.id, "orbit");

    const after = freshDashboard();
    const panel = after.panels.find((p) => p.id === target.id)!;
    expect(panel.layouts.orbit).toBeNull();
    expect(panel.layouts.board).toEqual(boardBefore);
    expect(panel.query).toEqual(target.query);
    // The panel still exists — this is not a delete.
    expect(after.panels).toHaveLength(before.panels.length);
  });

  it("compacts the view it hid the panel from, without touching that panel's other views", () => {
    const before = freshDashboard();
    const [first, second, ...rest] = before.panels;
    // Stack the two directly on top of each other in orbit only, so removing
    // the top one has an unambiguous, assumption-free effect: the one below
    // it must rise to fill the gap. Every other seeded panel is pushed well
    // out of the way first — Orbit's own seeded layout (docs/ui-revamp-plan.md
    // §10) places several of them at x0/y0 too, which would otherwise overlap
    // this test's two-panel stack and make the compaction ambiguous.
    useDashboard
      .getState()
      .setLayouts("orbit", [
        { id: first!.id, x: 0, y: 0, w: 6, h: 4 },
        { id: second!.id, x: 0, y: 4, w: 6, h: 4 },
        ...rest.map((p, i) => ({ id: p.id, x: 0, y: 1000 + i * 10, w: 6, h: 4 })),
      ]);
    const secondBoardBefore = freshDashboard().panels.find((p) => p.id === second!.id)!.layouts.board!;

    useDashboard.getState().hideFromView(first!.id, "orbit");

    const after = freshDashboard();
    const secondAfter = after.panels.find((p) => p.id === second!.id)!;
    expect(secondAfter.layouts.orbit).toEqual({ x: 0, y: 0, w: 6, h: 4 });
    // Board, where nothing was hidden, is exactly as it was.
    expect(secondAfter.layouts.board).toEqual(secondBoardBefore);
  });

  it("is a no-op when the panel is already hidden from that view", () => {
    const before = freshDashboard();
    const target = before.panels[0]!;
    useDashboard.getState().hideFromView(target.id, "orbit");
    const once = freshDashboard();

    useDashboard.getState().hideFromView(target.id, "orbit");
    expect(freshDashboard()).toEqual(once);
  });

  it("does nothing for a panel id that does not exist", () => {
    const before = freshDashboard();
    useDashboard.getState().hideFromView("no-such-panel", "orbit");
    expect(freshDashboard()).toEqual(before);
  });
});

describe("showInView — hideFromView's undo (ADR 0002)", () => {
  it("gives the panel a slot in the view it was hidden from, leaving every other view untouched", () => {
    const before = freshDashboard();
    const target = before.panels[0]!;
    const boardBefore = target.layouts.board!;
    useDashboard.getState().hideFromView(target.id, "orbit");

    useDashboard.getState().showInView(target.id, "orbit");

    const after = freshDashboard().panels.find((p) => p.id === target.id)!;
    expect(after.layouts.orbit).not.toBeNull();
    expect(after.layouts.board).toEqual(boardBefore);
  });

  it("does not collide with a panel already occupying that view", () => {
    const before = freshDashboard();
    const [first, second] = before.panels;
    useDashboard.getState().hideFromView(first!.id, "orbit");

    useDashboard.getState().showInView(first!.id, "orbit");

    const after = freshDashboard();
    const firstBox = after.panels.find((p) => p.id === first!.id)!.layouts.orbit!;
    const secondBox = after.panels.find((p) => p.id === second!.id)!.layouts.orbit!;
    const overlaps = firstBox.x < secondBox.x + secondBox.w && firstBox.x + firstBox.w > secondBox.x && firstBox.y < secondBox.y + secondBox.h && firstBox.y + firstBox.h > secondBox.y;
    expect(overlaps).toBe(false);
  });

  it("is a no-op when the panel already has a slot in that view", () => {
    const before = freshDashboard();
    const target = before.panels[0]!;
    useDashboard.getState().showInView(target.id, "orbit");
    expect(freshDashboard()).toEqual(before);
  });

  it("does nothing for a panel id that does not exist", () => {
    const before = freshDashboard();
    useDashboard.getState().showInView("no-such-panel", "orbit");
    expect(freshDashboard()).toEqual(before);
  });
});

describe("hydrate", () => {
  it("migrates a stored v1 dashboard and re-persists it at the current version", async () => {
    const v1 = {
      id: "default",
      name: "Fleet overview",
      panels: [
        {
          id: "p1",
          title: "Pack temperature",
          viz: "timeseries",
          query: { stream: "battery", fields: ["cell_temp_max_c"], scope: "inherit", aggregation: "max", groupBy: null },
          options: { thresholds: [55, 62], decimals: 1 },
          layout: { x: 0, y: 0, w: 6, h: 7 },
          meta: { createdBy: "seed", prompt: null, createdAt: 1 },
        },
      ],
    };
    store["byteprism.dashboard"] = { version: 1, dashboard: v1 };

    await useDashboard.getState().hydrate();

    const state = useDashboard.getState();
    expect(state.hydrated).toBe(true);
    expect(state.dashboard.panels[0]!.query.field).toBe("cell_temp_max_c");
    expect(state.dashboard.panels[0]!.options.thresholds[0]).toEqual({ value: 55, level: "warn" });

    const persisted = store["byteprism.dashboard"] as { version: number };
    expect(persisted.version).toBe(SCHEMA_VERSION);
  });

  it("falls back to the seed, without throwing, when the stored copy fails validation", async () => {
    store["byteprism.dashboard"] = { version: SCHEMA_VERSION, dashboard: { nonsense: true } };

    await expect(useDashboard.getState().hydrate()).resolves.toBeUndefined();

    const state = useDashboard.getState();
    expect(state.hydrated).toBe(true);
    expect(dashboardSchema.safeParse(state.dashboard).success).toBe(true);
  });

  it("shows nothing in its place, and saves nothing, when storage cannot be read", async () => {
    const storage = await import("../../../shared/storage/workspace");
    vi.mocked(storage.get).mockRejectedValueOnce(new Error("offline"));
    const before = store["byteprism.dashboard"];

    await expect(useDashboard.getState().hydrate()).resolves.toBeUndefined();
    expect(useDashboard.getState().loadFailed).toBe(true);
    expect(store["byteprism.dashboard"]).toBe(before);
    useDashboard.setState({ loadFailed: false });
  });
});

describe("dashboards from the browser-only version", () => {
  const mine = () => ({ id: "mine", name: "Mine", projectId: "haul-trk", panels: [makePanel({ title: "Old", viz: "stat", stream: "battery", field: "soc_pct" })] });
  const old = () => ({ version: SCHEMA_VERSION, dashboards: [mine()], activeId: "mine" });

  it("adds them to the account and opens the one that was open", async () => {
    await expect(useDashboard.getState().importDashboards(old())).resolves.toBe(true);
    expect(useDashboard.getState().dashboard.name).toBe("Mine");
    expect(JSON.stringify(store["byteprism.dashboard"])).toContain("Mine");
  });

  it("keeps both when the same board was edited in both places", async () => {
    useDashboard.getState().addPanel(mine().panels[0]!);
    const account = useDashboard.getState().dashboard;
    await useDashboard.getState().importDashboards({ version: SCHEMA_VERSION, dashboards: [{ ...mine(), id: account.id }], activeId: account.id });
    const ids = useDashboard.getState().dashboards.map((d) => d.id);
    expect(ids).toContain(account.id);
    expect(ids).toContain(`${account.id}-browser`);
  });

  it("says it was incomplete when a panel could not be read, so the old copy is kept", async () => {
    const damaged = { ...mine(), panels: [...mine().panels, { ...mine().panels[0]!, viz: "nope" }] };
    await expect(useDashboard.getState().importDashboards({ version: SCHEMA_VERSION, dashboards: [damaged], activeId: "mine" })).resolves.toBe(false);
  });

  it("rejects when the account could not be written", async () => {
    const storage = await import("../../../shared/storage/workspace");
    vi.mocked(storage.set).mockRejectedValueOnce(new Error("offline"));
    await expect(useDashboard.getState().importDashboards(old())).rejects.toThrow("offline");
    expect(useDashboard.getState().dashboards.map((d) => d.id)).not.toContain("mine");
  });
});

describe("a saved dashboard that cannot be read is recovered, never silently lost", () => {
  const goodPanel = (title: string) => makePanel({ title, viz: "stat", stream: "battery", field: "soc_pct" });

  beforeEach(() => {
    useDashboard.setState({ notice: null });
  });

  it("keeps the valid panels, backs the original up, and says what happened", async () => {
    const a = goodPanel("Keep A");
    const b = goodPanel("Keep B");
    const damaged = { ...goodPanel("Broken"), viz: "not-a-chart" };
    const mine = { id: "mine", name: "Mine", projectId: "haul-trk", panels: [a, damaged, b] };
    const original = { version: SCHEMA_VERSION, dashboards: [mine], activeId: "mine" };
    store["byteprism.dashboard"] = original;

    await useDashboard.getState().hydrate();

    const state = useDashboard.getState();
    expect(state.dashboard.panels.map((p) => p.title)).toEqual(["Keep A", "Keep B"]);
    expect(state.dashboard.name).toBe("Mine");
    // Salvage rebuilds from id, name and panels; the project comes back too.
    expect(state.dashboard.projectId).toBe("haul-trk");
    expect(state.notice).toEqual({ kind: "salvaged", kept: 2, dropped: 1, backedUp: true });
    // The untouched original is what the user can download.
    expect((store["byteprism.dashboard.backup"] as { original: unknown }).original).toEqual(original);
    // The salvaged board, not the damaged one, is what is saved from now on.
    const saved = store["byteprism.dashboard"] as { dashboards: Array<{ id: string; panels: unknown[] }> };
    expect(saved.dashboards.find((d) => d.id === "mine")!.panels).toHaveLength(2);
  });

  it("salvages a damaged pre-v5 save into Fleet Overview's slot", async () => {
    const damaged = { ...goodPanel("Broken"), viz: "not-a-chart" };
    store["byteprism.dashboard"] = { version: 4, dashboard: { id: "default", name: "Fleet overview", panels: [goodPanel("Keep A"), damaged] } };

    await useDashboard.getState().hydrate();

    const state = useDashboard.getState();
    expect(state.dashboard.id).toBe("default");
    expect(state.dashboard.panels.map((p) => p.title)).toEqual(["Keep A"]);
    expect(state.notice).toEqual({ kind: "salvaged", kept: 1, dropped: 1, backedUp: true });
    expect(state.dashboards.map((d) => d.id)).toEqual(seedDashboards().map((d) => d.id));
  });

  it("starts from the starter board, with a backup and a notice, when nothing is salvageable", async () => {
    const original = { version: SCHEMA_VERSION, dashboard: { nonsense: true } };
    store["byteprism.dashboard"] = original;

    await useDashboard.getState().hydrate();

    expect(useDashboard.getState().notice).toEqual({ kind: "reset", dropped: 0, backedUp: true });
    expect((store["byteprism.dashboard.backup"] as { original: unknown }).original).toEqual(original);
    expect(dashboardSchema.safeParse(useDashboard.getState().dashboard).success).toBe(true);
  });

  it("still backs up a dashboard too damaged for a migration to read (null)", async () => {
    store["byteprism.dashboard"] = { version: 1, dashboard: null };

    await expect(useDashboard.getState().hydrate()).resolves.toBeUndefined();

    expect(useDashboard.getState().notice?.kind).toBe("reset");
    expect(store["byteprism.dashboard.backup"]).toBeDefined();
  });

  it("does not overwrite the stored copy when the backup could not be written", async () => {
    const original = { version: SCHEMA_VERSION, dashboard: { nonsense: true } };
    store["byteprism.dashboard"] = original;
    const idb = await import("../../../shared/storage/workspace");
    vi.mocked(idb.set).mockRejectedValueOnce(new Error("quota"));

    await useDashboard.getState().hydrate();

    expect(useDashboard.getState().notice).toEqual({ kind: "reset", dropped: 0, backedUp: false });
    expect(store["byteprism.dashboard"]).toEqual(original);
  });

  it("shows no notice for a healthy saved dashboard", async () => {
    store["byteprism.dashboard"] = { version: SCHEMA_VERSION, dashboard: useDashboard.getState().dashboard };
    await useDashboard.getState().hydrate();
    expect(useDashboard.getState().notice).toBeNull();
  });

  it("readBackup returns the original as downloadable text, or null when there is none", async () => {
    const { readBackup } = await import("./persistence");
    expect(await readBackup()).toBeNull();

    store["byteprism.dashboard"] = { version: SCHEMA_VERSION, dashboard: { nonsense: true } };
    await useDashboard.getState().hydrate();

    expect(JSON.parse((await readBackup())!).original.dashboard).toEqual({ nonsense: true });
  });

  it("tells the user when an edit is rejected, instead of ignoring it, and clears that on the next good edit", () => {
    const target = useDashboard.getState().dashboard.panels[0]!;

    useDashboard.getState().updatePanel(target.id, { title: "" });
    expect(useDashboard.getState().notice).toEqual({ kind: "edit-rejected" });

    useDashboard.getState().updatePanel(target.id, { title: "Renamed" });
    expect(useDashboard.getState().notice).toBeNull();
  });

  it("dismissNotice clears it", async () => {
    useDashboard.setState({ notice: { kind: "edit-rejected" } });
    useDashboard.getState().dismissNotice();
    expect(useDashboard.getState().notice).toBeNull();
  });
});

describe("seed layouts per view", () => {
  const overlaps = (a: { x: number; y: number; w: number; h: number }, b: typeof a) =>
    a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;

  it.each(["orbit", "ledger", "topology", "board"] as const)("%s has a slot for some panels and none overlap", (view) => {
    useDashboard.getState().resetToSeed();
    const boxes = freshDashboard().panels.flatMap((p) => (p.layouts[view] ? [{ title: p.title, ...p.layouts[view]! }] : []));
    expect(boxes.length).toBeGreaterThanOrEqual(3);
    for (let i = 0; i < boxes.length; i++) {
      for (let j = i + 1; j < boxes.length; j++) {
        expect(overlaps(boxes[i]!, boxes[j]!), `${view}: ${boxes[i]!.title} overlaps ${boxes[j]!.title}`).toBe(false);
      }
    }
  });

  it("board carries every chart type of the Prism Board mock", () => {
    useDashboard.getState().resetToSeed();
    const vizOnBoard = new Set(freshDashboard().panels.filter((p) => p.layouts.board).map((p) => p.viz));
    for (const viz of ["stat", "gauge", "timeseries", "bar", "donut", "heatmap", "map", "treemap", "funnel", "stateTimeline", "histogram", "boxPlot", "bubbleScatter", "radar", "energyBridge", "table", "rangeBars", "calendar", "uptimeStrip"]) {
      expect(vizOnBoard.has(viz as never), viz).toBe(true);
    }
  });
});

describe("several dashboards (v5)", () => {
  beforeEach(() => {
    useDashboard.setState({ dashboards: seedDashboards(), activeId: "default", dashboard: seedDashboards()[0]! });
  });

  it("seeds the six Bytebeam views, each opening on a real project", () => {
    const seeds = seedDashboards();
    expect(seeds.map((d) => d.name)).toEqual(["Fleet Overview", "Battery Health", "Truck Operations", "National Freight", "OTA Rollout", "Platform Health & Ingest"]);
    for (const d of seeds) {
      expect(dashboardSchema.safeParse(d).success, d.name).toBe(true);
      expect(getFleet(d.projectId!), d.name).toBeDefined();
      expect(d.description, d.name).toBeTruthy();
    }
  });

  it("lays out every new seed dashboard with no overlaps and no panel below its readable size", () => {
    const overlaps = (a: { x: number; y: number; w: number; h: number }, b: typeof a) =>
      a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;
    for (const d of seedDashboards().slice(1)) {
      const boxes = d.panels.map((p) => ({ title: p.title, viz: p.viz, ...p.layouts.board! }));
      for (const b of boxes) {
        const min = readableMin(b.viz);
        expect(b.w >= min.w && b.h >= min.h, `${d.name}: ${b.title} is ${b.w}x${b.h}, below ${min.w}x${min.h}`).toBe(true);
      }
      for (let i = 0; i < boxes.length; i++) {
        for (let j = i + 1; j < boxes.length; j++) {
          expect(overlaps(boxes[i]!, boxes[j]!), `${d.name}: ${boxes[i]!.title} overlaps ${boxes[j]!.title}`).toBe(false);
        }
      }
    }
  });

  it("says on the truck dashboard itself that the tenant is assumed", () => {
    expect(seedDashboards().find((d) => d.id === "truck-operations")!.description).toMatch(/assumed tenant/i);
  });

  it("answers every seed panel with data on its own project — no seed panel is born empty or broken", () => {
    // A fixed afternoon in IST, so the answer cannot depend on the hour the
    // suite runs (a seed on the overnight project would go stale at night).
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(Date.UTC(2026, 11, 20, 9, 30));
    onTestFinished(() => {
      vi.useRealTimers();
    });
    const now = Date.now();
    for (const d of seedDashboards()) {
      for (const p of d.panels) {
        const out = handle(buildPanelRequest(p, { fleetId: d.projectId!, deviceId: null, region: null, range: "6h", now }), null);
        expect(out.status, `${d.name} / ${p.title}`).toBe("ok");
      }
    }
    // Every seed panel through the real Worker logic: slow, and the point.
  }, 30_000);

  it("switches dashboards, keeping each one's own panels, and remembers the choice", async () => {
    useDashboard.getState().selectDashboard("ota-rollout");
    const state = useDashboard.getState();
    expect(state.activeId).toBe("ota-rollout");
    expect(state.dashboard.name).toBe("OTA Rollout");
    await vi.waitFor(() => expect((store["byteprism.dashboard"] as { activeId: string }).activeId).toBe("ota-rollout"));
  });

  it("edits only the active dashboard", () => {
    useDashboard.getState().selectDashboard("battery-health");
    const target = freshDashboard().panels[0]!;
    useDashboard.getState().updatePanel(target.id, { title: "Renamed" });
    const lists = useDashboard.getState().dashboards;
    expect(lists.find((d) => d.id === "battery-health")!.panels[0]!.title).toBe("Renamed");
    expect(lists.find((d) => d.id === "default")!.panels.some((p) => p.title === "Renamed")).toBe(false);
  });

  it("puts a deleted panel back exactly, and saves it", async () => {
    const before = freshDashboard();
    const removed = useDashboard.getState().removePanel(before.panels[3]!.id);
    expect(freshDashboard().panels).toHaveLength(before.panels.length - 1);
    expect(useDashboard.getState().restorePanel(removed!)).toBe(true);
    expect(freshDashboard()).toEqual(before);
    const saved = store["byteprism.dashboard"] as { dashboards: Array<{ id: string }> };
    expect(saved.dashboards.find((d) => d.id === before.id)).toEqual(before);
    expect(useDashboard.getState().removePanel("nope")).toBeNull();
  });

  it("ignores an unknown dashboard id", () => {
    useDashboard.getState().selectDashboard("nope");
    expect(useDashboard.getState().activeId).toBe("default");
  });

  it("resets the active dashboard to its own seed", () => {
    useDashboard.getState().selectDashboard("truck-operations");
    const first = freshDashboard().panels[0]!;
    useDashboard.getState().removePanel(first.id);
    useDashboard.getState().resetToSeed();
    expect(freshDashboard().panels.map((p) => p.title)).toEqual(seedDashboards()[2]!.panels.map((p) => p.title));
  });

  it("folds a pre-v5 saved dashboard into Fleet Overview's slot instead of listing it twice", async () => {
    const v4 = structuredClone(seedDashboards()[0]!) as Record<string, unknown> & { panels: Array<Record<string, unknown>> };
    delete v4.projectId;
    delete v4.description;
    v4.name = "Fleet overview";
    v4.panels = v4.panels.slice(0, 2).map((p) => {
      const query = { ...(p.query as Record<string, unknown>) };
      delete query.cohort;
      return { ...p, query };
    });
    store["byteprism.dashboard"] = { version: 4, dashboard: v4 };

    await useDashboard.getState().hydrate();

    const state = useDashboard.getState();
    expect(state.dashboards.map((d) => d.id)).toEqual(seedDashboards().map((d) => d.id));
    expect(state.dashboard.id).toBe("default");
    expect(state.dashboard.name).toBe("Fleet Overview");
    expect(state.dashboard.projectId).toBe("zypp-del");
    expect(state.dashboard.panels).toHaveLength(2);
    expect(state.dashboard.panels[0]!.query.cohort).toBeNull();
    expect((store["byteprism.dashboard"] as { version: number; dashboards: unknown[] }).dashboards).toHaveLength(6);
  });

  it("keeps the good dashboards when one stored v5 dashboard fails validation", async () => {
    const seeds = seedDashboards();
    store["byteprism.dashboard"] = { version: SCHEMA_VERSION, dashboards: [seeds[0], { nonsense: true }, seeds[3]], activeId: "ota-rollout" };

    await useDashboard.getState().hydrate();

    const state = useDashboard.getState();
    expect(state.activeId).toBe("ota-rollout");
    // The broken one is skipped and every seed the list lacked comes back.
    expect(new Set(state.dashboards.map((d) => d.id))).toEqual(new Set(seeds.map((d) => d.id)));
  });
});

describe("reset on a dashboard with no seed", () => {
  beforeEach(() => {
    useDashboard.setState({ dashboards: seedDashboards(), activeId: "default", dashboard: seedDashboards()[0]! });
  });

  it("never overwrites Fleet Overview: it removes the seedless dashboard and opens the user's overview untouched", () => {
    // Regression: reset on the stress dashboard fell back to the Fleet
    // Overview seed, whose id is "default" — so commit() replaced the user's
    // customised overview and left the stress dashboard in the list.
    const custom = freshDashboard().panels[0]!;
    useDashboard.getState().updatePanel(custom.id, { title: "My customised panel" });
    useDashboard.getState().loadStressDashboard();
    expect(useDashboard.getState().activeId).toBe("stress");

    useDashboard.getState().resetToSeed();

    const state = useDashboard.getState();
    expect(state.dashboards.some((d) => d.id === "stress")).toBe(false);
    expect(state.activeId).toBe("default");
    expect(state.dashboard.panels.find((p) => p.id === custom.id)!.title).toBe("My customised panel");
  });
});

describe("a stored dashboard that cannot be read at all, among others that can", () => {
  it("loads the others, backs the original up, and says how many could not be read", async () => {
    // Regression: a dashboard that failed validation was skipped on load and
    // then deleted by the next save. Now the whole original is backed up
    // before anything is overwritten, and the user is told.
    useDashboard.setState({ notice: null });
    const seeds = seedDashboards();
    const broken = { id: "mine", name: "Broken", panels: "not a list" };
    const original = { version: SCHEMA_VERSION, dashboards: [seeds[0], broken], activeId: "default" };
    store["byteprism.dashboard"] = original;

    await useDashboard.getState().hydrate();

    const state = useDashboard.getState();
    expect(state.dashboards.some((d) => d.id === "mine")).toBe(false);
    expect(state.dashboards.map((d) => d.id)).toEqual(seeds.map((d) => d.id));
    expect(state.notice).toEqual({ kind: "dashboards-lost", count: 1, dropped: 0, backedUp: true });
    expect((store["byteprism.dashboard.backup"] as { original: unknown }).original).toEqual(original);
  });
});

describe("seed panel wording", () => {
  it("does not call the presence strip uptime", () => {
    const titles = seedDashboards().flatMap((d) => d.panels.map((p) => p.title));
    expect(titles).toContain("Reporting periods");
    expect(titles).not.toContain("Reporting uptime");
  });
});
