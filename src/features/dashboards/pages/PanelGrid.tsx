/**
 * Panel grid — the editable, free-form layout one Dashboards view style reads
 * and writes (today: Board; see docs/ui-revamp-plan.md P4 for the others).
 *
 * Pointer drag and resize run through dnd-kit sensors; the keyboard path is
 * first-class rather than an afterthought, which is the whole justification for
 * not using react-grid-layout. Every move and resize is announced through a
 * live region, so the layout is operable without sight of it.
 *
 * All layout maths lives in gridEngine.ts and is unit-tested; this file is the
 * React and input binding only. Which view it renders is a prop, not
 * something it decides — every mutator it calls (`setLayouts`, `removePanel`)
 * is already keyed by view, per ADR 0002, so a drag here can never move a
 * panel in another view.
 */

import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import {
  DndContext,
  PointerSensor,
  useDraggable,
  useSensor,
  useSensors,
  type DragEndEvent,
  type DragMoveEvent,
  type DragStartEvent,
} from "@dnd-kit/core";
import { Panel } from "./Panel";
import { PanelModal } from "./PanelModal";
import { useDashboard } from "../data/dashboardsStore";
import { arriveAt } from "../../../shared/ui/arrive";
import { useUi } from "../../../app/uiStore";
import { SHOW_AUTO_FIT } from "../../../app/featureFlags";
import {
  autoFit,
  boxStyle,
  deltaToGrid,
  GAP,
  gridHeight,
  moveBy,
  reflow,
  resizeBy,
  ROW_HEIGHT,
  type Box,
} from "../domain/gridEngine";
import { readableMin, type DashView, type PanelSpec } from "../domain/panelSpec";
import { columnsForView } from "../domain/viewLayout";
import { Icon } from "../../../shared/ui/Icon";

const NARROW = 640;
// Space below the grid that isn't a panel — the footer's own text plus the
// page's bottom padding — reserved so "fits the page" doesn't just hide the
// footer under the last row instead of hiding the scrollbar.
const BELOW_GRID_RESERVE = 96;

type DraggableBinding = Pick<ReturnType<typeof useDraggable>, "attributes" | "listeners" | "setActivatorNodeRef">;

function DragHandle({ attributes, listeners, setActivatorNodeRef }: DraggableBinding) {
  return (
    <button
      ref={setActivatorNodeRef}
      {...listeners}
      {...attributes}
      type="button"
      aria-label="Drag to move panel"
      title="Drag to move · or focus the panel and press Space"
      className="cursor-grab touch-none rounded p-1 text-muted transition duration-150 hover:bg-sunken hover:text-ink active:scale-90 active:cursor-grabbing"
    >
      <Icon name="drag" className="text-[12px]" />
    </button>
  );
}

interface FrameProps {
  spec: PanelSpec;
  box: Box;
  width: number;
  columns: number;
  interactive: boolean;
  lifted: boolean;
  /** True while this panel is pointer-dragged: it rides the cursor from its
   *  origin box, and the drop slot (not this frame) marks where it will land. */
  dragging: boolean;
  /** True for a moment after the panel is created: it eases in (and, if it
   *  came from a prompt, gets a brief accent glow) so the eye finds it. */
  entering: boolean;
  /** False until the grid has painted once at its measured width: the first
   *  layout must not animate in from the unmeasured (width 0) positions. */
  animate: boolean;
  onKey: (event: React.KeyboardEvent) => void;
  onResizeStart: (event: React.PointerEvent) => void;
  onEdit: () => void;
  onRemove: () => void;
  onDuplicate: () => void;
  onHide: () => void;
  onExpand: (opener: HTMLElement) => void;
}

function Frame({
  spec,
  box,
  width,
  columns,
  interactive,
  lifted,
  dragging,
  entering,
  animate,
  onKey,
  onResizeStart,
  onEdit,
  onRemove,
  onDuplicate,
  onHide,
  onExpand,
}: FrameProps) {
  const geometry = boxStyle(box, width, columns);
  // While the editor sheet is open, which panel it is editing: that one is
  // ringed and the rest recede. The selector returns a three-way string, so
  // opening the editor re-renders each frame once, and later edits not at all.
  const spotlight = useDashboard((s) => (s.editingPanelId === null ? "none" : s.editingPanelId === spec.id ? "on" : "off"));
  const { attributes, listeners, setNodeRef, setActivatorNodeRef, transform } = useDraggable({ id: spec.id, disabled: !interactive });

  return (
    <div
      ref={setNodeRef}
      style={{
        position: "absolute",
        ...geometry,
        transition: lifted || dragging || !animate ? "none" : "left var(--motion-base) var(--ease-out), top var(--motion-base) var(--ease-out)",
        ...(dragging && transform
          ? { transform: `translate3d(${transform.x}px, ${transform.y}px, 0)`, zIndex: 30, opacity: 0.92, boxShadow: "0 12px 32px rgba(0,0,0,0.28)" }
          : null),
      }}
      data-panel-id={spec.id}
      tabIndex={0}
      role="group"
      aria-label={`${spec.title}, row ${box.y + 1}, column ${box.x + 1}, ${box.w} by ${box.h}${lifted ? ", lifted" : ""}`}
      onKeyDown={onKey}
      className={
        "group outline-none" +
        (lifted ? " ring-2 ring-accent-mark ring-offset-2 ring-offset-canvas rounded-[var(--radius-panel)]" : "") +
        // The panel being edited comes forward: a heavier ring, an accent glow
        // that lifts it off the page, and a stacking order above its neighbours
        // so the glow is not clipped by them.
        (spotlight === "on"
          ? " z-10 ring-[3px] ring-accent-mark ring-offset-2 ring-offset-canvas rounded-[var(--radius-panel)] shadow-[0_18px_44px_-10px_color-mix(in_srgb,var(--color-accent-mark)_55%,transparent)]"
          : "") +
        // The rest go properly grey, not just faint: with colour gone, the one
        // coloured panel is unmistakable in light and dark. Dimmed, not disabled:
        // hovering lifts one back and its edit icon still switches to it.
        (spotlight === "off" ? " opacity-45 grayscale hover:opacity-80 hover:grayscale-0" : "") +
        (spotlight !== "none" ? " transition-[opacity,filter] duration-150 motion-reduce:transition-none" : "") +
        // The glow is a box-shadow, so the frame needs the panel's own radius to follow.
        (entering ? ` panel-enter rounded-[var(--radius-panel)]${spec.meta.createdBy === "ai" ? " panel-enter-ai" : ""}` : "")
      }
    >
      {/* Words as well as colour: ring and glow alone would not tell everyone
          which panel the sheet is editing. Decorative: the sheet's own label
          already names the panel for assistive tech. */}
      {spotlight === "on" && (
        <span
          aria-hidden="true"
          className="pointer-events-none absolute -top-2.5 left-4 z-20 inline-flex items-center gap-1 rounded-full bg-accent px-2.5 py-0.5 text-[11px] font-semibold text-accent-ink shadow-sm"
        >
          <Icon name="edit" className="text-[9px]" />
          Editing
        </span>
      )}
      <Panel
        spec={spec}
        fill
        actions={
          // One strip, one row, aligned to the header's own line (the panel's
          // padding on top and right): the editing icons fade in on hover and
          // focus, while Expand — the last icon — is always there. Same size and
          // spacing for every icon, so they read as one set.
          <div className="absolute top-[var(--spacing-panel)] right-[var(--spacing-panel)] z-10 flex items-center gap-0.5 rounded-full px-0.5 transition-colors duration-150 group-has-[:focus-visible]:bg-surface group-hover:bg-surface">
          {/* A compact tile (two columns wide) cannot fit six icons beside its title,
              so its editing icons drop to a row just under Expand instead of
              covering the title. */}
          <div
            className={
              "flex translate-x-1.5 items-center gap-0.5 opacity-0 transition duration-150 ease-out group-has-[:focus-visible]:translate-x-0 group-has-[:focus-visible]:opacity-100 group-hover:translate-x-0 group-hover:opacity-100" +
              (box.w <= 2 ? " absolute top-full right-0 mt-1 rounded-full bg-surface px-1 shadow-[0_1px_4px_rgba(0,0,0,0.2)]" : "")
            }
          >
            <button type="button" onClick={onEdit} aria-label={`Edit ${spec.title}`} className="rounded p-1 text-muted transition duration-150 hover:bg-sunken hover:text-ink active:scale-90">
              <Icon name="edit" className="text-[12px]" />
            </button>
            <button type="button" onClick={onDuplicate} aria-label={`Duplicate ${spec.title}`} className="rounded p-1 text-muted transition duration-150 hover:bg-sunken hover:text-ink active:scale-90">
              <Icon name="duplicate" className="text-[12px]" />
            </button>
            <button
              type="button"
              onClick={onHide}
              aria-label={`Remove ${spec.title} from this view`}
              title="Removes it from this view only — the panel itself isn't deleted, and you can bring it back from the panel below this grid"
              className="rounded p-1 text-muted transition duration-150 hover:bg-sunken hover:text-ink active:scale-90"
            >
              <Icon name="close" className="text-[12px]" />
            </button>
            <button type="button" onClick={onRemove} aria-label={`Delete ${spec.title}`} className="rounded p-1 text-muted transition duration-150 hover:bg-crit/10 hover:text-crit-ink active:scale-90">
              <Icon name="delete" className="text-[12px]" />
            </button>
            {interactive && <DragHandle attributes={attributes} listeners={listeners} setActivatorNodeRef={setActivatorNodeRef} />}
          </div>
            <button
              type="button"
              onClick={(event) => onExpand(event.currentTarget)}
              aria-label={`Expand ${spec.title}`}
              title="Expand"
              className="group/expand rounded p-1 text-muted transition duration-150 hover:bg-sunken hover:text-ink active:scale-90"
            >
              {/* The glyph itself grows a touch on hover — the one icon that is always on show. */}
              <Icon name="expand" className="inline-block text-[12px] transition-transform duration-150 group-hover/expand:scale-125" />
            </button>
          </div>
        }
      />

      {interactive && (
        <span
          onPointerDown={onResizeStart}
          role="presentation"
          title="Drag to resize · or press Shift with the arrow keys"
          className="absolute right-1.5 bottom-1.5 h-3 w-3 cursor-se-resize touch-none text-muted hover:text-ink"
        >
          {/* The familiar textarea grip: two diagonal strokes in the corner.
              Always visible, so resizability is discoverable without hovering. */}
          <svg viewBox="0 0 12 12" aria-hidden="true" className="h-3 w-3" fill="none" stroke="currentColor" strokeWidth="1.25" strokeLinecap="round">
            <path d="M11 4 4 11M11 8 8 11" />
          </svg>
        </span>
      )}

      {lifted && (
        <span className="absolute -top-6 left-0 rounded bg-accent px-2 py-0.5 font-mono text-[12px] text-accent-ink">
          arrows move · shift+arrows resize · space to drop
        </span>
      )}
    </div>
  );
}

export function PanelGrid({ view }: { view: DashView }) {
  const panels = useDashboard((s) => s.dashboard.panels);
  const setLayouts = useDashboard((s) => s.setLayouts);
  const setEditing = useDashboard((s) => s.setEditing);
  const removePanel = useDashboard((s) => s.removePanel);
  const duplicatePanel = useDashboard((s) => s.duplicatePanel);
  const hideFromView = useDashboard((s) => s.hideFromView);
  const showInView = useDashboard((s) => s.showInView);
  const autoFitRequest = useUi((s) => s.autoFitRequest);

  const hostRef = useRef<HTMLDivElement | null>(null);
  const [width, setWidth] = useState(1200);
  const [liftedId, setLiftedId] = useState<string | null>(null);
  const [announcement, setAnnouncement] = useState("");
  // The expanded panel, and the button that opened it (focus returns there).
  const [expanded, setExpanded] = useState<{ id: string; opener: HTMLElement } | null>(null);
  // The panel a pointer drag has lifted, and how many grid cells it is over from
  // its origin. Held in cells, not pixels, so state (and the live re-layout)
  // only changes when the target cell does.
  const [drag, setDrag] = useState<{ id: string; dx: number; dy: number } | null>(null);

  // Panels created while the grid is on screen ease in, so the eye finds them —
  // a new panel can land below the fold, where nothing else says it arrived.
  // Only after hydration: before it the grid shows the seed, and swapping that
  // for the saved dashboard must not make every panel "new".
  const hydrated = useDashboard((s) => s.hydrated);
  const knownIds = useRef<Set<string> | null>(null);
  const [entering, setEntering] = useState<ReadonlySet<string>>(new Set());
  useEffect(() => {
    if (!hydrated) return;
    const ids = panels.map((p) => p.id);
    const known = knownIds.current;
    knownIds.current = new Set(ids);
    if (!known) return;
    const fresh = ids.filter((id) => !known.has(id));
    // A handful is a user adding or duplicating; many at once is a bulk swap
    // (reset to seed, the stress dashboard) where a flash of 30 panels is noise.
    if (fresh.length === 0 || fresh.length > 3) return;

    setEntering((prev) => new Set([...prev, ...fresh]));
    const last = fresh[fresh.length - 1];
    const frame = requestAnimationFrame(() => {
      // Scrolled to and ringed once the scroll lands, so a panel that arrives
      // below the fold is not found only by hunting. Focus stays where it is: the
      // user is usually in the ask bar and may type another request.
      arriveAt(hostRef.current?.querySelector<HTMLElement>(`[data-panel-id="${last}"]`), { focus: false });
    });
    // Not cleared in the cleanup: `panels` changes again on any drag or resize,
    // and cancelling here would leave these panels flagged as entering for good.
    window.setTimeout(() => {
      setEntering((prev) => new Set([...prev].filter((id) => !fresh.includes(id))));
    }, 1400);
    return () => cancelAnimationFrame(frame);
  }, [hydrated, panels]);
  const resizing = useRef<{ id: string; startX: number; startY: number } | null>(null);

  useLayoutEffect(() => {
    const host = hostRef.current;
    if (!host) return;
    const observer = new ResizeObserver(([entry]) => entry && setWidth(entry.contentRect.width));
    observer.observe(host);
    setWidth(host.clientWidth);
    return () => observer.disconnect();
  }, []);

  // A panel deleted from elsewhere while expanded simply closes the view.
  const expandedSpec = expanded ? panels.find((p) => p.id === expanded.id) : undefined;

  // Panels glide between layouts (a drag, an auto-fit) but must not glide into
  // their first layout: the measured width arrives after the first render, and
  // without this every panel slid in from a width-0 position on mount — which
  // is also what pushed Ledger, Orbit and Topology sideways at tablet width.
  const [animate, setAnimate] = useState(false);
  useEffect(() => {
    const id = requestAnimationFrame(() => setAnimate(true));
    return () => cancelAnimationFrame(id);
  }, []);

  const narrow = width > 0 && width < NARROW;
  const columns = narrow ? 4 : columnsForView(view);
  // A panel with no slot in this view's `layouts` is hidden from it (ADR
  // 0002) and simply does not appear here — not an error, not a crash, the
  // same way any other view will treat it.
  // Memoised: rebuilt on every render it was a new array each time, so every
  // callback and effect that lists it as a dependency re-ran on every render.
  const stored = useMemo<Box[]>(
    () => panels.filter((p) => p.layouts[view] !== null).map((p) => ({ id: p.id, ...p.layouts[view]! })),
    [panels, view],
  );
  // Below the tablet breakpoint the dashboard reflows to one column in reading
  // order rather than shrinking panels into illegibility. The stored layout is
  // untouched, so going back to a wide screen restores it exactly.
  const settled = narrow ? reflow(stored, columns) : stored;
  // While dragging, every other panel is laid out as it will be after the drop
  // (a live preview), and the dragged panel's landing box becomes the slot.
  const boxes = drag && !narrow ? moveBy(stored, drag.id, drag.dx, drag.dy, columns) : settled;
  const slot = drag && !narrow ? boxes.find((b) => b.id === drag.id) : undefined;

  const sensors = useSensors(useSensor(PointerSensor, { activationConstraint: { distance: 4 } }));

  const commit = useCallback(
    (next: Box[], message: string) => {
      setLayouts(view, next);
      setAnnouncement(message);
    },
    [setLayouts, view],
  );

  const performAutoFit = useCallback(() => {
    const host = hostRef.current;
    if (!host || narrow) return; // narrow is already one column in reading order — nothing to pack

    const top = host.getBoundingClientRect().top;
    const availablePx = Math.max(window.innerHeight - top - BELOW_GRID_RESERVE, ROW_HEIGHT * 2);
    const availableRows = (availablePx + GAP) / (ROW_HEIGHT + GAP);

    const minSize = (id: string) => {
      const spec = panels.find((p) => p.id === id);
      return spec ? readableMin(spec.viz) : { w: 2, h: 3 };
    };

    const next = autoFit(stored, minSize, availableRows, columns);
    commit(next, `Auto-fit: arranged ${next.length} panel${next.length === 1 ? "" : "s"} to fit the page`);
  }, [narrow, stored, panels, columns, commit]);

  // A command-palette or toolbar request to auto-fit — the grid is the only
  // place that knows the viewport, so it owns running the fit; everywhere
  // else just asks for one.
  const performAutoFitRef = useRef(performAutoFit);
  useEffect(() => {
    performAutoFitRef.current = performAutoFit;
  });
  useEffect(() => {
    if (autoFitRequest > 0) performAutoFitRef.current();
  }, [autoFitRequest]);

  const onDragStart = (event: DragStartEvent) => setDrag({ id: String(event.active.id), dx: 0, dy: 0 });

  const onDragMove = (event: DragMoveEvent) => {
    const id = String(event.active.id);
    const { dx, dy } = deltaToGrid(event.delta.x, event.delta.y, width, columns);
    setDrag((current) => (current && current.dx === dx && current.dy === dy ? current : { id, dx, dy }));
  };

  const onDragEnd = (event: DragEndEvent) => {
    setDrag(null);
    const id = String(event.active.id);
    const { dx, dy } = deltaToGrid(event.delta.x, event.delta.y, width, columns);
    if (dx === 0 && dy === 0) return;
    const next = moveBy(stored, id, dx, dy, columns);
    const moved = next.find((b) => b.id === id);
    commit(next, `Moved to row ${(moved?.y ?? 0) + 1}, column ${(moved?.x ?? 0) + 1}`);
  };

  // Pointer resize is deliberately not a dnd-kit draggable: it needs live
  // feedback on every move, not a single delta at the end.
  const onResizeStart = (id: string) => (event: React.PointerEvent) => {
    event.preventDefault();
    (event.target as Element).setPointerCapture?.(event.pointerId);
    resizing.current = { id, startX: event.clientX, startY: event.clientY };
  };

  useEffect(() => {
    const onMove = (event: PointerEvent) => {
      const state = resizing.current;
      if (!state) return;
      const { dx, dy } = deltaToGrid(event.clientX - state.startX, event.clientY - state.startY, width, columns);
      if (dx === 0 && dy === 0) return;
      resizing.current = { ...state, startX: event.clientX, startY: event.clientY };
      const next = resizeBy(stored, state.id, dx, dy, columns);
      setLayouts(view, next);
    };
    const onUp = () => {
      if (resizing.current) setAnnouncement("Resized");
      resizing.current = null;
    };
    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", onUp);
    return () => {
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", onUp);
    };
  }, [stored, width, columns, setLayouts, view]);

  const onKey = (id: string) => (event: React.KeyboardEvent) => {
    if (narrow) return;

    if (event.key === " " || event.key === "Spacebar") {
      event.preventDefault();
      setLiftedId((current) => {
        const next = current === id ? null : id;
        setAnnouncement(next ? "Lifted. Arrows move, shift and arrows resize, space to drop." : "Dropped.");
        return next;
      });
      return;
    }

    if (event.key === "Escape" && liftedId === id) {
      event.preventDefault();
      setLiftedId(null);
      setAnnouncement("Cancelled.");
      return;
    }

    if (liftedId !== id) return;

    const step: Record<string, [number, number]> = {
      ArrowLeft: [-1, 0],
      ArrowRight: [1, 0],
      ArrowUp: [0, -1],
      ArrowDown: [0, 1],
    };
    const delta = step[event.key];
    if (!delta) return;
    event.preventDefault();

    const [dx, dy] = delta;
    if (event.shiftKey) {
      const next = resizeBy(stored, id, dx, dy, columns);
      const box = next.find((b) => b.id === id);
      commit(next, `Resized to ${box?.w} by ${box?.h}`);
    } else {
      const next = moveBy(stored, id, dx, dy, columns);
      const box = next.find((b) => b.id === id);
      commit(next, `Moved to row ${(box?.y ?? 0) + 1}, column ${(box?.x ?? 0) + 1}`);
    }
  };

  const hidden = panels.filter((p) => p.layouts[view] === null);

  return (
    <>
      <div aria-live="polite" className="sr-only">
        {announcement}
      </div>

      {/* Hidden for now (SHOW_AUTO_FIT in app/featureFlags.ts). Set it to true to
          bring the button back; performAutoFit and the palette command are intact. */}
      {SHOW_AUTO_FIT && !narrow && (
        <div className="mb-3 flex justify-end">
          <button
            type="button"
            onClick={performAutoFit}
            title="Rearrange every panel to remove scrolling, without shrinking any past a readable size"
            className="min-h-[36px] rounded-[var(--radius-control)] border border-line-strong bg-surface px-3 text-[13px] text-ink hover:bg-sunken"
          >
            Auto-fit panels
          </button>
        </div>
      )}

      <DndContext sensors={sensors} onDragStart={onDragStart} onDragMove={onDragMove} onDragEnd={onDragEnd} onDragCancel={() => setDrag(null)}>
        <div ref={hostRef} className="relative w-full" style={{ height: gridHeight(boxes) }}>
          {slot && (
            <div
              data-testid="drop-slot"
              aria-hidden="true"
              style={{
                position: "absolute",
                ...boxStyle(slot, width, columns),
                transition: animate ? "left var(--motion-base) var(--ease-out), top var(--motion-base) var(--ease-out)" : "none",
              }}
              className="pointer-events-none rounded-[var(--radius-panel)] border-2 border-dashed border-accent-mark bg-accent/10"
            />
          )}
          {panels.map((spec) => {
            const dragging = drag?.id === spec.id;
            // The dragged panel stays at its origin and rides the cursor; the
            // slot, not the panel, shows where it will land.
            const box = (dragging ? stored : boxes).find((b) => b.id === spec.id);
            if (!box) return null;
            return (
              <Frame
                key={spec.id}
                spec={spec}
                box={box}
                width={width}
                columns={columns}
                interactive={!narrow}
                lifted={liftedId === spec.id}
                dragging={dragging}
                entering={entering.has(spec.id)}
                animate={animate}
                onKey={onKey(spec.id)}
                onResizeStart={onResizeStart(spec.id)}
                onEdit={() => setEditing(spec.id)}
                onRemove={() => removePanel(spec.id)}
                onDuplicate={() => duplicatePanel(spec.id)}
                onHide={() => hideFromView(spec.id, view)}
                onExpand={(opener) => setExpanded({ id: spec.id, opener })}
              />
            );
          })}
        </div>
      </DndContext>

      {/* After the grid, not before it: panels a view does not place are the
          exception, and a disclosure above the first chart pushes the data down. */}
      {hidden.length > 0 && (
        <details className="mt-4 rounded-[var(--radius-panel)] border border-line bg-sunken px-3 py-2 text-[13px]">
          <summary className="cursor-pointer text-muted">
            {hidden.length} panel{hidden.length === 1 ? "" : "s"} hidden from this view
          </summary>
          <ul className="mt-2 flex flex-col gap-1.5">
            {hidden.map((p) => (
              <li key={p.id} className="flex items-center justify-between gap-3">
                <span className="text-ink">{p.title}</span>
                <button
                  type="button"
                  onClick={() => showInView(p.id, view)}
                  aria-label={`Show ${p.title} here`}
                  className="rounded-[var(--radius-control)] border border-line-strong bg-surface px-2 py-0.5 text-[12px] text-ink hover:bg-canvas"
                >
                  Show here
                </button>
              </li>
            ))}
          </ul>
        </details>
      )}


      {narrow && (
        <p className="mt-3 text-[12px] text-muted">
          Narrow screen: panels are stacked in reading order and the saved layout is left untouched.
        </p>
      )}

      {expandedSpec && <PanelModal spec={expandedSpec} opener={expanded!.opener} onClose={() => setExpanded(null)} />}
    </>
  );
}
