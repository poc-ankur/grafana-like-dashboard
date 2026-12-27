/** The first-visit cards and the later tips, as the user meets them. The store
 *  is loaded afresh for each test, which is what a new visit is. */

import { act, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("../shared/storage/workspace", async (importOriginal) => ({ ...(await importOriginal()), 
  get: vi.fn(() => Promise.resolve(undefined)),
  set: vi.fn(() => Promise.resolve()),
}));

async function visit() {
  vi.resetModules();
  const { useGuide } = await import("./guideStore");
  const { Welcome } = await import("./Welcome");
  const { TipToast } = await import("./TipToast");
  const page = render(
    <>
      <Welcome />
      <main id="dashboard">
        <p>Panels</p>
      </main>
      <TipToast />
    </>,
  );
  return { guide: useGuide, leave: page.unmount };
}

const welcome = () => screen.queryByRole("region", { name: "Welcome to BytePrism" });

beforeEach(() => {
  localStorage.clear();
  window.matchMedia = ((media: string) => ({ matches: false, media, addEventListener: () => {}, removeEventListener: () => {} })) as unknown as typeof window.matchMedia;
});

describe("Welcome", () => {
  it("shows three cards on the first visit, and not on the next, even if it was ignored", async () => {
    const first = await visit();
    expect(welcome()).toBeVisible();
    expect(screen.getAllByRole("heading", { level: 3 }).map((h) => h.textContent)).toEqual(["Ask", "Read", "Change"]);
    first.leave();

    await visit();
    expect(welcome()).not.toBeInTheDocument();
  });

  it("can be skipped, and focus moves on to the dashboard", async () => {
    await visit();
    await userEvent.click(screen.getByRole("button", { name: "Got it" }));
    expect(welcome()).not.toBeInTheDocument();
    expect(screen.getByRole("main")).toHaveFocus();
  });

  it("leads to Help", async () => {
    const { guide } = await visit();
    await userEvent.click(screen.getByRole("button", { name: "Open Help" }));
    expect(guide.getState().helpOpen).toBe(true);
    expect(welcome()).not.toBeInTheDocument();
  });
});

describe("tips", () => {
  const seen = () => localStorage.setItem("byteprism.welcomeSeen", "1");

  it("shows one after the range has been changed by hand three times, then no other in this visit", async () => {
    seen();
    const { guide } = await visit();
    act(() => guide.getState().noticed("range-changed"));
    act(() => guide.getState().noticed("range-changed"));
    expect(screen.queryByText(/^Tip:/)).not.toBeInTheDocument();
    act(() => guide.getState().noticed("range-changed"));
    expect(screen.getByText(/^Tip: You can also type “last 7 days”/)).toBeVisible();

    await userEvent.click(screen.getByRole("button", { name: "Dismiss" }));
    act(() => guide.getState().noticed("panel-hidden"));
    expect(screen.queryByText(/^Tip:/)).not.toBeInTheDocument();
  });

  it("does not repeat a tip on a later visit", async () => {
    seen();
    const first = await visit();
    act(() => first.guide.getState().noticed("panel-hidden"));
    expect(screen.getByText(/^Tip: It is not deleted/)).toBeVisible();
    first.leave();

    const { guide } = await visit();
    act(() => guide.getState().noticed("panel-hidden"));
    expect(screen.queryByText(/^Tip:/)).not.toBeInTheDocument();
  });

  it("stays off for good once turned off", async () => {
    seen();
    const first = await visit();
    act(() => first.guide.getState().noticed("panel-hidden"));
    await userEvent.click(screen.getByRole("button", { name: "Turn tips off" }));
    first.leave();

    const { guide } = await visit();
    expect(guide.getState().tipsOff).toBe(true);
    act(() => guide.getState().noticed("panel-added"));
    expect(screen.queryByText(/^Tip:/)).not.toBeInTheDocument();
  });

  it("does not teach a feature the user has found, and withdraws the tip when they do", async () => {
    seen();
    const { guide } = await visit();
    act(() => guide.getState().noticed("panel-hidden"));
    act(() => guide.getState().used("show-here"));
    expect(screen.queryByText(/^Tip:/)).not.toBeInTheDocument();
    expect(localStorage.getItem("byteprism.tipsDone")).toBe("show-here");
  });

  it("keeps quiet while the first-visit cards are up", async () => {
    const { guide } = await visit();
    act(() => guide.getState().noticed("panel-hidden"));
    expect(screen.queryByText(/^Tip:/)).not.toBeInTheDocument();
  });

  it("works when storage is blocked", async () => {
    const get = vi.spyOn(Storage.prototype, "getItem").mockImplementation(() => {
      throw new Error("blocked");
    });
    const set = vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
      throw new Error("blocked");
    });
    vi.resetModules();
    const { useGuide } = await import("./guideStore");
    expect(useGuide.getState().welcome).toBe(true);
    expect(() => useGuide.getState().welcomeShown()).not.toThrow();
    get.mockRestore();
    set.mockRestore();
  });
});
