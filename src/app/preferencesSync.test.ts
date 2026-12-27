// @vitest-environment jsdom
/** Saved preferences are applied, later changes saved, and a failed read writes nothing. */

import { beforeEach, describe, expect, it, vi } from "vitest";
import { get, set } from "../shared/storage/workspace";
import { ApiFailure, errorFromReply } from "../shared/api/apiError";
import { useErrorToast } from "../shared/ui/errorToast";
import { syncPreferences } from "./preferencesSync";
import { useUi } from "./uiStore";

vi.mock("../shared/storage/workspace", () => ({ get: vi.fn(), set: vi.fn(async () => {}) }));

const settle = () => new Promise((resolve) => setTimeout(resolve));

beforeEach(() => {
  vi.mocked(set).mockClear();
  window.history.replaceState(null, "", "/dashboards");
  useUi.setState({ theme: "light", sidebarCollapsed: false, dashView: "board" });
});

describe("syncPreferences", () => {
  it("applies what was saved, then saves changes only", async () => {
    vi.mocked(get).mockResolvedValue({ theme: "dark", sidebarCollapsed: true });
    const stop = syncPreferences();
    await settle();
    expect(useUi.getState()).toMatchObject({ theme: "dark", sidebarCollapsed: true });
    expect(set).not.toHaveBeenCalled();
    useUi.getState().setPaletteOpen(true);
    expect(set).not.toHaveBeenCalled();
    useUi.getState().setTheme("light");
    expect(set).toHaveBeenCalledWith("byteprism.preferences", { theme: "light", dashView: "board", sidebarCollapsed: true });
    stop();
  });

  it("says when a change could not be saved, but not when it is waiting for a sign-in", async () => {
    vi.mocked(get).mockResolvedValue({});
    const stop = syncPreferences();
    await settle();
    vi.mocked(set).mockRejectedValueOnce(new ApiFailure("x", errorFromReply(401, null)));
    useUi.getState().setTheme("dark");
    await settle();
    expect(useErrorToast.getState().shown).toBeNull();
    vi.mocked(set).mockRejectedValueOnce(new ApiFailure("x", errorFromReply(500, null)));
    useUi.getState().setTheme("light");
    await settle();
    expect(useErrorToast.getState().shown?.message).toContain("could not be saved to your account");
    stop();
  });

  it("writes nothing when the saved copy cannot be read", async () => {
    vi.mocked(get).mockRejectedValue(new Error("offline"));
    const stop = syncPreferences();
    await settle();
    useUi.getState().setTheme("dark");
    expect(set).not.toHaveBeenCalled();
    stop();
  });
});
