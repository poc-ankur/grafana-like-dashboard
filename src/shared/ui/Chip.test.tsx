import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { Chip } from "./Chip";

describe("Chip", () => {
  it("tints by tone and hides its dot from assistive tech", () => {
    render(<Chip tone="crit">Critical</Chip>);
    const chip = screen.getByText("Critical");
    expect(chip).toHaveClass("bg-crit-weak", "text-crit-ink", "rounded-full");
    expect(chip.querySelector<HTMLElement>("[aria-hidden='true']")!.style.background).toBe("var(--color-crit)");
  });

  it("is neutral with no dot unless one is given", () => {
    const { rerender } = render(<Chip>idle</Chip>);
    expect(screen.getByText("idle").children).toHaveLength(0);
    rerender(<Chip dot="var(--color-stale)">idle</Chip>);
    expect(screen.getByText("idle").children).toHaveLength(1);
  });
});
