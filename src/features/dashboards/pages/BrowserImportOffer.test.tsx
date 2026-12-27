/** The old browser copy is removed only once the account has all of it. */

import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { del, get } from "idb-keyval";
import { useDashboard } from "../data/dashboardsStore";
import { BrowserImportOffer } from "./BrowserImportOffer";

vi.mock("idb-keyval", () => ({ get: vi.fn(), del: vi.fn(async () => {}) }));

const importDashboards = vi.fn();
const add = () => userEvent.click(screen.getByRole("button", { name: "Add them to my account" }));

beforeEach(() => {
  vi.mocked(del).mockClear();
  importDashboards.mockReset();
  vi.mocked(get).mockResolvedValue({ version: 5, dashboards: [], activeId: "x" });
  useDashboard.setState({ hydrated: true, importDashboards });
});

describe("BrowserImportOffer", () => {
  it("is absent when this browser holds nothing", async () => {
    vi.mocked(get).mockResolvedValue(undefined);
    render(<BrowserImportOffer />);
    await waitFor(() => expect(get).toHaveBeenCalled());
    expect(screen.queryByRole("status")).toBeNull();
  });

  it("deletes the old copy after the account has it", async () => {
    importDashboards.mockResolvedValue(true);
    render(<BrowserImportOffer />);
    await screen.findByRole("status");
    await add();
    await waitFor(() => expect(del).toHaveBeenCalledWith("byteprism.dashboard"));
    expect(screen.queryByRole("status")).toBeNull();
  });

  it.each([
    ["some of it could not be read", () => importDashboards.mockResolvedValue(false)],
    ["the save failed", () => importDashboards.mockRejectedValue(new Error("offline"))],
  ])("keeps it when %s", async (_, arrange) => {
    arrange();
    render(<BrowserImportOffer />);
    await screen.findByRole("status");
    await add();
    await waitFor(() => expect(importDashboards).toHaveBeenCalled());
    expect(del).not.toHaveBeenCalled();
  });
});
