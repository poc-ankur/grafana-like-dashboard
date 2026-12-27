/** The guide bot's practice copy: whatever is done in it, the saved work is not
 *  written to, and ending it gives back exactly what was there. */

import { beforeEach, describe, expect, it, vi } from "vitest";

const set = vi.fn(() => Promise.resolve());
vi.mock("../../../shared/storage/workspace", async (importOriginal) => ({ ...(await importOriginal()),  get: vi.fn(() => Promise.resolve(undefined)), set }));

const { useDashboard, PRACTICE_ID } = await import("./dashboardsStore");
const { seedDashboards } = await import("./seed");

const state = () => useDashboard.getState();

beforeEach(() => {
  const list = seedDashboards();
  useDashboard.setState({ dashboards: list, dashboard: list[0]!, activeId: list[0]!.id, practice: null, undoable: null });
  set.mockClear();
});

describe("practice copy", () => {
  it("never writes to storage, whatever is done in it", () => {
    state().startPractice();
    const [a, b] = state().dashboard.panels;
    state().updatePanel(a!.id, { title: "Changed" });
    state().deletePanel(a!.id);
    state().undo();
    state().duplicatePanel(b!.id);
    state().hideFromView(b!.id, "board");
    state().removePanel(b!.id);
    expect(set).not.toHaveBeenCalled();
  });

  it("ends with the saved dashboards exactly as before", () => {
    const before = { dashboard: state().dashboard, dashboards: state().dashboards, activeId: state().activeId };
    state().startPractice();
    expect(state().activeId).toBe(PRACTICE_ID);
    expect(state().dashboard.name).toBe(`${before.dashboard.name} (practice)`);
    state().deletePanel(state().dashboard.panels[0]!.id);
    state().endPractice();
    expect(state()).toMatchObject(before);
    expect(state().practice).toBeNull();
    expect(state().undoable).toBeNull();
    expect(set).not.toHaveBeenCalled();
  });

  it("starting twice keeps the first snapshot", () => {
    const original = state().dashboard;
    state().startPractice();
    state().removePanel(state().dashboard.panels[0]!.id);
    state().startPractice();
    state().endPractice();
    expect(state().dashboard).toEqual(original);
  });

  it.each([
    ["opening another dashboard", () => state().selectDashboard(state().dashboards[1]!.id)],
    ["a reset", () => state().resetToSeed()],
    ["the speed test", () => state().loadStressDashboard()],
  ])("%s ends practice first", (_, act) => {
    state().startPractice();
    act();
    expect(state().practice).toBeNull();
    expect(state().dashboards.some((d) => d.id === PRACTICE_ID)).toBe(false);
  });
});
