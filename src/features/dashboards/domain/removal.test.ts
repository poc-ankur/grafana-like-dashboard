import { describe, expect, it } from "vitest";
import { seedDashboards } from "../data/seed";
import { overlaps, type Box } from "./gridEngine";
import { DASH_VIEWS, type PanelSpec } from "./panelSpec";
import { putBack, takeOut } from "./removal";

const seeds = seedDashboards().map((d) => [d.name, d.panels] as const);
const removed = (panels: readonly PanelSpec[], id: string) => {
  const out = takeOut(panels, id);
  if (!out) throw new Error("not found");
  return out;
};
const boxes = (panels: readonly PanelSpec[], view: (typeof DASH_VIEWS)[number]): Box[] => panels.flatMap((p) => (p.layouts[view] ? [{ id: p.id, ...p.layouts[view]! }] : []));

describe("deleting and putting back", () => {
  it.each(seeds)("%s: any panel returns to its exact place in all four views", (_name, panels) => {
    for (const { id } of panels) {
      const out = removed(panels, id);
      expect(out.panels.some((p) => p.id === id)).toBe(false);
      expect(putBack(out.panels, out.removed)).toEqual(panels);
    }
  });

  it("keeps a rearrangement made since, and still restores the views nobody touched", () => {
    const panels = seeds[0]![1];
    const target = panels.find((p) => p.layouts.board && p.layouts.ledger)!;
    const out = removed(panels, target.id);
    const moved = out.panels.find((p) => p.layouts.board)!;
    const since = out.panels.map((p) => (p.id === moved.id ? { ...p, title: "Renamed", layouts: { ...p.layouts, board: { ...p.layouts.board!, y: 90 } } } : p));
    const back = putBack(since, out.removed);

    expect(boxes(back, "ledger")).toEqual(boxes(panels, "ledger"));
    expect(back.find((p) => p.id === moved.id)?.title).toBe("Renamed");
    const board = boxes(back, "board");
    expect(board.some((b) => b.id === target.id)).toBe(true);
    for (const a of board) expect(board.some((b) => overlaps(a, b)), a.id).toBe(false);
  });

  it("does not put a panel back twice", () => {
    const panels = seeds[0]![1];
    const out = removed(panels, panels[0]!.id);
    expect(putBack(panels, out.removed)).toEqual(panels);
    expect(takeOut(panels, "nope")).toBeNull();
  });
});
