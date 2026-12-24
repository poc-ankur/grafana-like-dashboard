/** The three-dots menu every panel carries: a keyboard-operable menu button. */

import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { PanelMenu } from "./PanelMenu";

function setup() {
  const actions = { onEdit: vi.fn(), onDuplicate: vi.fn(), onHide: vi.fn(), onRemove: vi.fn() };
  render(
    <>
      <PanelMenu title="Pack voltage" {...actions} />
      <button type="button">Elsewhere</button>
    </>,
  );
  return { actions, trigger: screen.getByRole("button", { name: "More options for Pack voltage" }) };
}

describe("PanelMenu", () => {
  it("is closed until asked, then lists the four panel actions with the first focused", async () => {
    const { trigger } = setup();
    expect(trigger).toHaveAttribute("aria-expanded", "false");
    expect(screen.queryByRole("menu")).not.toBeInTheDocument();

    await userEvent.click(trigger);

    expect(trigger).toHaveAttribute("aria-expanded", "true");
    expect(screen.getAllByRole("menuitem").map((i) => i.getAttribute("aria-label"))).toEqual([
      "Edit Pack voltage",
      "Duplicate Pack voltage",
      "Remove Pack voltage from this view",
      "Delete Pack voltage",
    ]);
    expect(screen.getByRole("menuitem", { name: "Edit Pack voltage" })).toHaveFocus();
  });

  it.each([
    ["Edit Pack voltage", "onEdit"],
    ["Duplicate Pack voltage", "onDuplicate"],
    ["Remove Pack voltage from this view", "onHide"],
    ["Delete Pack voltage", "onRemove"],
  ] as const)("%s runs its action once and closes", async (name, handler) => {
    const { trigger, actions } = setup();
    await userEvent.click(trigger);
    await userEvent.click(screen.getByRole("menuitem", { name }));
    expect(actions[handler]).toHaveBeenCalledTimes(1);
    expect(screen.queryByRole("menu")).not.toBeInTheDocument();
  });

  it("moves with the arrow keys, wrapping, and Home and End", async () => {
    const { trigger } = setup();
    await userEvent.click(trigger);
    const item = (name: RegExp) => screen.getByRole("menuitem", { name });
    await userEvent.keyboard("{ArrowDown}");
    expect(item(/^Duplicate/)).toHaveFocus();
    await userEvent.keyboard("{ArrowUp}{ArrowUp}");
    expect(item(/^Delete/)).toHaveFocus();
    await userEvent.keyboard("{Home}");
    expect(item(/^Edit/)).toHaveFocus();
    await userEvent.keyboard("{End}");
    expect(item(/^Delete/)).toHaveFocus();
  });

  it("Escape closes it and puts focus back on the three dots", async () => {
    const { trigger } = setup();
    await userEvent.click(trigger);
    await userEvent.keyboard("{Escape}");
    expect(screen.queryByRole("menu")).not.toBeInTheDocument();
    expect(trigger).toHaveFocus();
  });

  it("closes on a press elsewhere, and on Tab", async () => {
    const { trigger } = setup();
    await userEvent.click(trigger);
    await userEvent.click(screen.getByRole("button", { name: "Elsewhere" }));
    expect(screen.queryByRole("menu")).not.toBeInTheDocument();

    await userEvent.click(trigger);
    await userEvent.tab();
    expect(screen.queryByRole("menu")).not.toBeInTheDocument();
  });
});

describe("PanelMenu — Remove and Delete", () => {
  it("says how they differ, in the menu itself: a tooltip never reaches a tablet", async () => {
    const { trigger } = setup();
    await userEvent.click(trigger);
    expect(screen.getByRole("menuitem", { name: "Remove Pack voltage from this view" })).toHaveAccessibleDescription("Hides it here only. Your other views keep it.");
    expect(screen.getByRole("menuitem", { name: "Delete Pack voltage" })).toHaveAccessibleDescription("Takes it out of every view.");
    expect(screen.getByText("Takes it out of every view.")).toBeVisible();
  });
});
