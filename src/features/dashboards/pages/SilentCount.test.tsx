/** The silent count explains itself when selected, not only in a tooltip. */

import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import type { Freshness } from "../../../shared/query/types";
import { SilentCount } from "./SilentCount";

const freshness: Freshness = { lastAt: 0, expectedEverySec: 10, stale: false, staleCount: 59, totalCount: 1200 };
const button = () => screen.getByRole("button", { name: "59/1200 not reporting. Why?" });

describe("SilentCount", () => {
  it("opens the reason on a press, and closes it on another", async () => {
    render(<SilentCount freshness={freshness} />);
    expect(button()).toHaveAttribute("aria-expanded", "false");
    await userEvent.click(button());
    expect(screen.getByRole("note")).toHaveTextContent("59 of 1200 devices have sent nothing for over three reporting intervals. They are excluded from this panel, not drawn as zero.");
    await userEvent.click(button());
    expect(screen.queryByRole("note")).not.toBeInTheDocument();
  });

  it("Escape closes only the note, not a dialog around it, and keeps focus on the count", async () => {
    const outer = vi.fn();
    render(
      <div onKeyDown={outer}>
        <SilentCount freshness={freshness} />
      </div>,
    );
    await userEvent.click(button());
    await userEvent.keyboard("{Escape}");
    expect(screen.queryByRole("note")).not.toBeInTheDocument();
    expect(button()).toHaveFocus();
    expect(outer).not.toHaveBeenCalledWith(expect.objectContaining({ key: "Escape" }));
  });

  it("closes on a press elsewhere", async () => {
    render(
      <>
        <SilentCount freshness={freshness} />
        <p>Elsewhere</p>
      </>,
    );
    await userEvent.click(button());
    await userEvent.click(screen.getByText("Elsewhere"));
    expect(screen.queryByRole("note")).not.toBeInTheDocument();
  });

  it("offers nothing when every device is reporting", () => {
    render(<SilentCount freshness={{ ...freshness, staleCount: 0 }} />);
    expect(screen.queryByRole("button")).not.toBeInTheDocument();
  });
});
