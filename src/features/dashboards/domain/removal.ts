/**
 * Deleting a panel so that it can be put back exactly where it was.
 *
 * Deleting closes the gap in all four views, which moves other panels. The
 * record therefore holds where every panel stood, not only the deleted one:
 * its own old position is not enough to undo the rest.
 */

import { compact, resolve, type Box } from "./gridEngine";
import { DASH_VIEWS, type DashView, type PanelSpec } from "./panelSpec";

type Layouts = PanelSpec["layouts"];

export interface RemovedPanel {
  spec: PanelSpec;
  /** Its place in the panel list, which is the reading and tab order. */
  index: number;
  /** Where every other panel stood before, by id. */
  layouts: Record<string, Layouts>;
}

const toBox = (id: string, layout: Layouts[DashView]): Box[] => (layout ? [{ id, ...layout }] : []);

/** `panels` with the given boxes in one view. A panel with no box keeps what it had. */
function place(panels: readonly PanelSpec[], view: DashView, boxes: readonly Box[]): PanelSpec[] {
  const byId = new Map(boxes.map((b) => [b.id, b]));
  return panels.map((p) => {
    const box = byId.get(p.id);
    return box ? { ...p, layouts: { ...p.layouts, [view]: { x: box.x, y: box.y, w: box.w, h: box.h } } } : p;
  });
}

export function takeOut(panels: readonly PanelSpec[], id: string): { panels: PanelSpec[]; removed: RemovedPanel } | null {
  const index = panels.findIndex((p) => p.id === id);
  const spec = panels[index];
  if (!spec) return null;
  const others = panels.filter((p) => p.id !== id);
  let next = others;
  for (const view of DASH_VIEWS) next = place(next, view, compact(others.flatMap((p) => toBox(p.id, p.layouts[view]))));
  return { panels: next, removed: { spec, index, layouts: Object.fromEntries(others.map((p) => [p.id, p.layouts])) } };
}

/**
 * A view nobody has rearranged since goes back to exactly how it was. In one
 * that has changed, the panel returns to its old position and the others make
 * room, so later work is kept rather than overwritten.
 */
export function putBack(panels: readonly PanelSpec[], removed: RemovedPanel): PanelSpec[] {
  const { spec, index, layouts } = removed;
  if (panels.some((p) => p.id === spec.id)) return [...panels];
  let next = [...panels.slice(0, index), spec, ...panels.slice(index)];
  for (const view of DASH_VIEWS) {
    const before = Object.entries(layouts).flatMap(([id, l]) => toBox(id, l[view]));
    const now = panels.flatMap((p) => toBox(p.id, p.layouts[view]));
    if (sameBoxes(compact(before), now)) next = place(next, view, before);
    else if (spec.layouts[view]) next = place(next, view, compact(resolve([...now, ...toBox(spec.id, spec.layouts[view])], spec.id)));
  }
  return next;
}

function sameBoxes(a: readonly Box[], b: readonly Box[]): boolean {
  const key = (boxes: readonly Box[]) => boxes.map((o) => [o.id, o.x, o.y, o.w, o.h].join()).sort().join(";");
  return key(a) === key(b);
}
