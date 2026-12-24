/**
 * The three dots on a panel: Edit, Duplicate, Remove from this view and Delete,
 * as one menu button. Keyboard follows the menu pattern — the first item takes
 * focus, arrows move, Escape returns to the dots.
 */

import { useEffect, useId, useRef, useState } from "react";
import { helpTarget } from "../../../shared/help/targets";
import { Icon, type IconName } from "../../../shared/ui/Icon";

/** Wider than the smallest panels, so near the page's edge it changes side. */
const MENU_PX = 230;

interface PanelMenuProps {
  title: string;
  onEdit: () => void;
  onDuplicate: () => void;
  onHide: () => void;
  onRemove: () => void;
}

export function PanelMenu({ title, onEdit, onDuplicate, onHide, onRemove }: PanelMenuProps) {
  const [open, setOpen] = useState(false);
  /** Opens rightwards from the dots where there is no room to their left. */
  const [toRight, setToRight] = useState(false);
  const id = useId();
  const root = useRef<HTMLDivElement | null>(null);
  const trigger = useRef<HTMLButtonElement | null>(null);

  useEffect(() => {
    if (!open) return;
    root.current?.querySelector<HTMLElement>('[role="menuitem"]')?.focus();
    const outside = (event: PointerEvent) => {
      if (!root.current?.contains(event.target as Node)) setOpen(false);
    };
    document.addEventListener("pointerdown", outside, true);
    return () => document.removeEventListener("pointerdown", outside, true);
  }, [open]);

  const onKeyDown = (event: React.KeyboardEvent) => {
    if (!open) return;
    if (event.key === "Tab") {
      setOpen(false);
      return;
    }
    if (event.key === "Escape") {
      event.preventDefault();
      event.stopPropagation();
      setOpen(false);
      trigger.current?.focus();
      return;
    }
    const items = Array.from(root.current?.querySelectorAll<HTMLElement>('[role="menuitem"]') ?? []);
    const at = items.indexOf(document.activeElement as HTMLElement);
    const next = { ArrowDown: at + 1, ArrowUp: at - 1, Home: 0, End: items.length - 1 }[event.key];
    if (next === undefined) return;
    event.preventDefault();
    items[(next + items.length) % items.length]?.focus();
  };

  const items: { icon: IconName; text: string; label: string; run: () => void; hint?: string; danger?: boolean }[] = [
    { icon: "edit", text: "Edit", label: `Edit ${title}`, run: onEdit },
    { icon: "duplicate", text: "Duplicate", label: `Duplicate ${title}`, run: onDuplicate },
    {
      icon: "close",
      text: "Remove from this view",
      label: `Remove ${title} from this view`,
      hint: "Hides it here only. Your other views keep it.",
      run: onHide,
    },
    { icon: "delete", text: "Delete", label: `Delete ${title}`, hint: "Takes it out of every view.", run: onRemove, danger: true },
  ];

  return (
    <div ref={root} className="relative" onKeyDown={onKeyDown}>
      <button
        ref={trigger}
        type="button"
        {...helpTarget("panel-menu")}
        aria-haspopup="menu"
        aria-expanded={open}
        aria-label={`More options for ${title}`}
        title="More options"
        onClick={(event) => {
          const page = root.current?.closest("main")?.getBoundingClientRect().left ?? 0;
          setToRight(event.currentTarget.getBoundingClientRect().right - MENU_PX < page);
          setOpen((was) => !was);
        }}
        className="grid size-6 place-items-center rounded-md text-muted transition duration-150 hover:bg-sunken hover:text-ink active:scale-90"
      >
        <Icon name="more" className="text-[13px]" />
      </button>
      {open && (
        <div
          role="menu"
          aria-label={`Options for ${title}`}
          style={{ width: MENU_PX }}
          className={
            (toRight ? "left-0" : "right-0") +
            " absolute top-full z-30 mt-1 flex flex-col rounded-xl border border-line bg-surface p-1 shadow-[0_12px_32px_-8px_rgba(0,0,0,0.28)]"
          }
        >
          {items.map((item) => (
            <button
              key={item.text}
              type="button"
              role="menuitem"
              tabIndex={-1}
              aria-label={item.label}
              aria-describedby={item.hint ? `${id}-${item.icon}` : undefined}
              onClick={() => {
                setOpen(false);
                // Focus goes back first: an action that removes the panel takes it anyway.
                trigger.current?.focus();
                item.run();
              }}
              className={
                "flex min-h-[34px] items-center gap-2.5 rounded-lg px-2.5 py-1 text-left text-[13px] " +
                (item.danger ? "text-crit-ink hover:bg-crit/10 focus-visible:bg-crit/10" : "text-ink hover:bg-sunken focus-visible:bg-sunken")
              }
            >
              <Icon name={item.icon} className="w-3.5 shrink-0 text-center text-[12px]" />
              <span>
                {item.text}
                {/* Said here and not in a tooltip: touch has none, and these two
                    are easily taken for the same thing. */}
                {item.hint && (
                  <span id={`${id}-${item.icon}`} aria-hidden="true" className="block text-[12px] text-muted">
                    {item.hint}
                  </span>
                )}
              </span>
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
