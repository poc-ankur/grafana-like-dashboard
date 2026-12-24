/**
 * The three dots on a panel: Edit, Duplicate, Remove from this view and Delete,
 * as one menu button. Keyboard follows the menu pattern — the first item takes
 * focus, arrows move, Escape returns to the dots.
 */

import { useEffect, useRef, useState } from "react";
import { Icon, type IconName } from "../../../shared/ui/Icon";

interface PanelMenuProps {
  title: string;
  onEdit: () => void;
  onDuplicate: () => void;
  onHide: () => void;
  onRemove: () => void;
}

export function PanelMenu({ title, onEdit, onDuplicate, onHide, onRemove }: PanelMenuProps) {
  const [open, setOpen] = useState(false);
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
      hint: "The panel is not deleted: bring it back from the list below the grid",
      run: onHide,
    },
    { icon: "delete", text: "Delete", label: `Delete ${title}`, run: onRemove, danger: true },
  ];

  return (
    <div ref={root} className="relative" onKeyDown={onKeyDown}>
      <button
        ref={trigger}
        type="button"
        aria-haspopup="menu"
        aria-expanded={open}
        aria-label={`More options for ${title}`}
        title="More options"
        onClick={() => setOpen((was) => !was)}
        className="grid size-6 place-items-center rounded-md text-muted transition duration-150 hover:bg-sunken hover:text-ink active:scale-90"
      >
        <Icon name="more" className="text-[13px]" />
      </button>
      {open && (
        <div
          role="menu"
          aria-label={`Options for ${title}`}
          className="absolute top-full right-0 z-30 mt-1 flex w-max min-w-[180px] flex-col rounded-xl border border-line bg-surface p-1 shadow-[0_12px_32px_-8px_rgba(0,0,0,0.28)]"
        >
          {items.map((item) => (
            <button
              key={item.text}
              type="button"
              role="menuitem"
              tabIndex={-1}
              aria-label={item.label}
              title={item.hint}
              onClick={() => {
                setOpen(false);
                // Focus goes back first: an action that removes the panel takes it anyway.
                trigger.current?.focus();
                item.run();
              }}
              className={
                "flex min-h-[34px] items-center gap-2.5 rounded-lg px-2.5 text-left text-[13px] " +
                (item.danger ? "text-crit-ink hover:bg-crit/10 focus-visible:bg-crit/10" : "text-ink hover:bg-sunken focus-visible:bg-sunken")
              }
            >
              <Icon name={item.icon} className="w-3.5 text-center text-[12px]" />
              {item.text}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
