/** CommandPalette — Auto-fit is parked behind SHOW_AUTO_FIT (featureFlags.ts),
 *  so its entry must be absent now and return the moment the flag is on. */

import { act, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { CommandPalette } from "./CommandPalette";
import { topicForCommand } from "../features/help/domain/topics";
import { useGuide } from "./guideStore";
import { useUi } from "./uiStore";

const flags = vi.hoisted(() => ({ autoFit: false }));
vi.mock("./featureFlags", () => ({
  get SHOW_AUTO_FIT() {
    return flags.autoFit;
  },
  SHOW_SHARE: false,
}));

vi.mock("../shared/storage/workspace", async (importOriginal) => ({ ...(await importOriginal()), 
  get: vi.fn(() => Promise.resolve(undefined)),
  set: vi.fn(() => Promise.resolve()),
}));

beforeEach(() => {
  flags.autoFit = false;
});

async function openPalette() {
  render(<CommandPalette />);
  await userEvent.keyboard("{Control>}k{/Control}");
  return screen.getByRole("dialog", { name: "Command palette" });
}

describe("CommandPalette — Auto-fit entry flag", () => {
  it("has no Auto-fit command while SHOW_AUTO_FIT is off", async () => {
    await openPalette();
    expect(screen.queryByText("Auto-fit panels to the page")).not.toBeInTheDocument();
    // The rest of the palette is unaffected.
    expect(screen.getByText("Toggle live updates")).toBeInTheDocument();
  });

  it("offers it again, and it requests an auto-fit, once the flag is on", async () => {
    flags.autoFit = true;
    await openPalette();
    const before = useUi.getState().autoFitRequest;
    await userEvent.click(screen.getByText("Auto-fit panels to the page"));
    expect(useUi.getState().autoFitRequest).toBe(before + 1);
  });
});

describe("CommandPalette — navigation toggle", () => {
  it("can collapse or expand the navigation from the keyboard", async () => {
    useUi.setState({ sidebarCollapsed: false });
    await openPalette();
    await userEvent.click(screen.getByText("Collapse or expand the navigation"));
    expect(useUi.getState().sidebarCollapsed).toBe(true);
  });
});

describe("CommandPalette — assistant", () => {
  it("opens the assistant", async () => {
    useUi.setState({ assistantOpen: false });
    await openPalette();
    await userEvent.click(screen.getByText("Ask the assistant"));
    expect(useUi.getState().assistantOpen).toBe(true);
    useUi.getState().closeAssistant();
  });
});

describe("CommandPalette — help", () => {
  it("has a help topic for every command, so none is a feature nobody can look up", async () => {
    await openPalette();
    const ids = screen.getAllByRole("option").map((o) => o.id.replace(/^cmd-/, ""));
    expect(ids.length).toBeGreaterThan(10);
    expect(ids.filter((id) => !topicForCommand(id))).toEqual([]);
  });

  it("opens Help, and the shortcut list directly", async () => {
    useGuide.setState({ helpOpen: false, helpAt: null });
    await openPalette();
    await userEvent.click(screen.getByText("Open help"));
    expect(useGuide.getState()).toMatchObject({ helpOpen: true, helpAt: null });
    await userEvent.keyboard("{Control>}k{/Control}");
    await userEvent.click(screen.getByText("Show keyboard shortcuts"));
    expect(useGuide.getState()).toMatchObject({ helpOpen: true, helpAt: "shortcuts" });
  });
});

describe("CommandPalette — opened from the header button", () => {
  const open = () => act(() => useUi.getState().setPaletteOpen(true));
  const dialog = () => screen.queryByRole("dialog", { name: "Command palette" });

  it("opens without the keyboard and gives focus back on Escape", async () => {
    render(
      <>
        <button type="button">Commands</button>
        <CommandPalette />
      </>,
    );
    const button = screen.getByRole("button", { name: "Commands" });
    button.focus();
    open();
    expect(dialog()).toBeInTheDocument();
    await userEvent.keyboard("{Escape}");
    expect(dialog()).not.toBeInTheDocument();
    expect(button).toHaveFocus();
  });

  it("starts each opening with an empty filter", async () => {
    render(<CommandPalette />);
    open();
    await userEvent.keyboard("live");
    await userEvent.keyboard("{Escape}");
    open();
    expect(screen.getByText("Collapse or expand the navigation")).toBeInTheDocument();
  });

  it("is not left open for the next sign-in", () => {
    const { unmount } = render(<CommandPalette />);
    open();
    unmount();
    expect(useUi.getState().paletteOpen).toBe(false);
  });
});
