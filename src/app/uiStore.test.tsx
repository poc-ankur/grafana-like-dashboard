/**
 * uiStore — dashView.
 *
 * Board is the default (docs/ui-revamp-plan.md §1): an existing user's first
 * load after the other three views ship must show exactly what they had
 * before. Persistence and the invalid-stored-value fallback are tested the
 * same way theme's already-working persistence is, module-fresh each time
 * since the store reads localStorage once, at module load.
 *
 * .tsx despite no JSX: uiStore touches `document`/`window` at import time
 * (theme application), which only the jsdom project provides.
 */

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const DASH_VIEW_KEY = "byteprism.dashView";

beforeEach(() => {
  localStorage.clear();
  vi.resetModules();
});

afterEach(() => {
  vi.resetModules();
});

describe("dashView", () => {
  it("defaults to board with nothing stored", async () => {
    const { useUi } = await import("./uiStore");
    expect(useUi.getState().dashView).toBe("board");
  });

  it("restores a previously chosen view from localStorage on load", async () => {
    localStorage.setItem(DASH_VIEW_KEY, "orbit");
    const { useUi } = await import("./uiStore");
    expect(useUi.getState().dashView).toBe("orbit");
  });

  it("falls back to board for a stored value that is not a real view", async () => {
    localStorage.setItem(DASH_VIEW_KEY, "not-a-real-view");
    const { useUi } = await import("./uiStore");
    expect(useUi.getState().dashView).toBe("board");
  });

  it("setDashView updates state and persists the choice", async () => {
    const { useUi } = await import("./uiStore");
    useUi.getState().setDashView("ledger");
    expect(useUi.getState().dashView).toBe("ledger");
    expect(localStorage.getItem(DASH_VIEW_KEY)).toBe("ledger");
  });
});

describe("sidebarCollapsed", () => {
  const SIDEBAR_KEY = "byteprism.sidebarCollapsed";

  it("starts expanded with nothing stored", async () => {
    const { useUi } = await import("./uiStore");
    expect(useUi.getState().sidebarCollapsed).toBe(false);
  });

  it("toggling flips it and persists the choice for the next load", async () => {
    const { useUi } = await import("./uiStore");
    useUi.getState().toggleSidebar();
    expect(useUi.getState().sidebarCollapsed).toBe(true);
    expect(localStorage.getItem(SIDEBAR_KEY)).toBe("1");

    vi.resetModules();
    const fresh = await import("./uiStore");
    expect(fresh.useUi.getState().sidebarCollapsed).toBe(true);

    fresh.useUi.getState().toggleSidebar();
    expect(localStorage.getItem(SIDEBAR_KEY)).toBe("0");
  });
});
