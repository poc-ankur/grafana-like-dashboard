/** Help as the user meets it: opened by button or "?", searched, and pointing at
 *  the page without changing anything on it. */

import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router-dom";
import { beforeEach, describe, expect, it } from "vitest";
import { helpTarget } from "../shared/help/targets";
import { useScope } from "../shared/scope/scopeStore";
import { useGuide } from "./guideStore";
import { HelpHost } from "./HelpHost";
import { useUi } from "./uiStore";

function setup({ narrow = false } = {}) {
  window.matchMedia = ((media: string) => ({ matches: narrow, media, addEventListener: () => {}, removeEventListener: () => {} })) as unknown as typeof window.matchMedia;
  render(
    <MemoryRouter initialEntries={["/dashboards"]}>
      <button type="button" onClick={() => useGuide.getState().openHelp()}>
        Open
      </button>
      <input aria-label="Note" />
      <div role="group" aria-label="Range" {...helpTarget("range")} />
      <select aria-label="Project" {...helpTarget("project")} />
      <HelpHost />
    </MemoryRouter>,
  );
}

const help = () => screen.queryByRole("complementary", { name: "Help" });
const open = () => userEvent.click(screen.getByRole("button", { name: "Open" }));

beforeEach(() => {
  localStorage.clear();
  useGuide.setState({ helpOpen: false, helpAt: null, tipsOff: false });
  useUi.setState({ assistantOpen: false, assistantExpanded: false, assistantRequest: null });
});

describe("Help — opening and closing", () => {
  it("takes focus on opening, and Escape gives it back", async () => {
    setup();
    await open();
    expect(screen.getByRole("heading", { name: "Help" })).toHaveFocus();
    await userEvent.keyboard("{Escape}");
    expect(help()).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Open" })).toHaveFocus();
  });

  it("? opens it at the keyboard shortcuts", async () => {
    setup();
    await userEvent.keyboard("?");
    expect(screen.getByRole("heading", { name: "Keyboard shortcuts" })).toHaveFocus();
  });

  it("? is just a character while the user is typing", async () => {
    setup();
    await userEvent.type(screen.getByLabelText("Note"), "why?");
    expect(screen.getByLabelText("Note")).toHaveValue("why?");
    expect(help()).not.toBeInTheDocument();
  });

  it("? does nothing behind a dialog", async () => {
    setup();
    const dialog = document.createElement("div");
    dialog.setAttribute("aria-modal", "true");
    document.body.append(dialog);
    await userEvent.keyboard("?");
    dialog.remove();
    expect(help()).not.toBeInTheDocument();
  });
});

describe("Help — contents", () => {
  it("has every section, with the demo tools apart from the product", async () => {
    setup();
    await open();
    expect(within(help()!).getAllByRole("heading", { level: 3 }).map((h) => h.textContent)).toEqual([
      "Start here",
      "Finding your way",
      "Reading the data",
      "Chart types",
      "Asking",
      "Changing panels",
      "Keyboard shortcuts",
      "Demo tools",
    ]);
  });

  it("search opens the matches, says how many, and says so when there are none", async () => {
    setup();
    await open();
    const search = screen.getByRole("searchbox", { name: "Search help" });
    await userEvent.type(search, "outlier");
    expect(screen.getByText("1 found")).toBeInTheDocument();
    expect(screen.getByText(/^A ring marks an unusual value/)).toBeVisible();
    await userEvent.clear(search);
    await userEvent.type(search, "zebra");
    expect(screen.getByText("Nothing found. Try another word.")).toBeInTheDocument();
  });

  it("offers examples for the project in view, and asks the assistant", async () => {
    useScope.getState().setFleet("haul-trk");
    setup();
    await open();
    await userEvent.click(screen.getByRole("button", { name: "Where are my trucks" }));
    expect(useUi.getState()).toMatchObject({ assistantOpen: true, assistantRequest: { prompt: "Where are my trucks" } });
  });

  it("can turn the later tips off and on", async () => {
    setup();
    await open();
    const tips = screen.getByRole("checkbox", { name: "Show tips now and then" });
    expect(tips).toBeChecked();
    await userEvent.click(tips);
    expect(useGuide.getState().tipsOff).toBe(true);
    await userEvent.click(tips);
    expect(useGuide.getState().tipsOff).toBe(false);
  });
});

describe("Help — Show me", () => {
  async function showMe(title: string) {
    await userEvent.type(screen.getByRole("searchbox"), title);
    await userEvent.click(screen.getByRole("button", { name: `Show me: ${title}` }));
  }

  it("marks the control, stays open beside the page, and changes nothing", async () => {
    setup();
    const scope = useScope.getState();
    await open();
    await showMe("Choose a project");
    await waitFor(() => expect(screen.getByLabelText("Project")).toHaveAttribute("data-arrived"));
    expect(screen.getByLabelText("Project")).toHaveFocus();
    expect(help()).toBeInTheDocument();
    expect(useScope.getState()).toBe(scope);
  });

  it("steps aside on a narrow screen, where it would cover the control", async () => {
    setup({ narrow: true });
    await open();
    await showMe("Change the time range");
    await waitFor(() => expect(screen.getByRole("group", { name: "Range" })).toHaveAttribute("data-arrived"));
    expect(help()).not.toBeInTheDocument();
  });

  it("says why when the control is not on the page", async () => {
    setup();
    await open();
    await showMe("Narrow to a region");
    expect(await screen.findByRole("alert", {}, { timeout: 3000 })).toHaveTextContent("The region filter appears only in projects with more than one region.");
  });
});
