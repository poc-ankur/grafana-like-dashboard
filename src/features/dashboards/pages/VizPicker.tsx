/**
 * Visualization picker for the panel editor.
 *
 * Replaces a flat, unordered 19-item <select>. People come to it with a
 * question ("how is it changing?", "is it healthy?"), not a chart name, so the
 * types are grouped by what they answer (VIZ_GROUPS) and each carries an icon:
 * a native <option> cannot draw one, which is why this is not a <select>.
 *
 * Built on native radio inputs, so arrow-key movement, one tab stop and the
 * "n of 19" announcement come from the platform instead of hand-written ARIA.
 * Compact on purpose: the editor is a 360px sheet, and the full 19 tiles are
 * ~700px, which made the sheet scroll beside the page. So it starts as a
 * one-line summary, and once opened shows the group headings with only one
 * group's tiles expanded (the one holding the current type), ~300px in all.
 * It stays open after a pick (changes apply live, and arrow keys select as
 * they move, so closing on change would fight keyboard users).
 */

import { useId, useState } from "react";
import { VIZ_GROUPS, VIZ_ICONS, VIZ_LABELS } from "../../../shared/charts/registry";
import { Icon } from "../../../shared/ui/Icon";
import type { VizType } from "../domain/panelSpec";

export function VizPicker({ value, onChange }: { value: VizType; onChange: (next: VizType) => void }) {
  const [open, setOpen] = useState(false);
  // A group the user opened by hand is only honoured for the type it was opened
  // under. Once the type changes (a pick, undo, the editor moving to another
  // panel) the open group follows the current type again, so the summary and
  // the expanded group can never disagree about what is selected.
  const [picked, setPicked] = useState<{ id: string; at: VizType } | null>(null);
  const openGroup =
    picked && picked.at === value ? picked.id : VIZ_GROUPS.find((g) => g.types.includes(value))?.id;
  const uid = useId();
  const labelId = `${uid}-label`;
  const currentId = `${uid}-current`;
  const listId = `${uid}-options`;

  return (
    <div>
      <span id={labelId} className="mb-1 block text-[12px] font-medium text-muted">
        Visualization
      </span>
      <button
        type="button"
        id="panel-viz"
        aria-expanded={open}
        aria-controls={listId}
        aria-labelledby={`${labelId} ${currentId}`}
        onClick={() => setOpen((o) => !o)}
        className="flex min-h-[40px] w-full items-center gap-2.5 rounded-[var(--radius-control)] border border-line-strong bg-surface px-2.5 text-left text-[13px] text-ink hover:bg-sunken"
      >
        <Icon name={VIZ_ICONS[value]} className="w-4 text-center text-[13px] text-accent-text" />
        <span id={currentId} className="flex-1">
          {VIZ_LABELS[value]}
        </span>
        <Icon name={open ? "caretUp" : "caretDown"} className="text-[10px] text-muted" />
      </button>

      {open && (
        <div id={listId} role="radiogroup" aria-labelledby={labelId} className="mt-1 flex flex-col gap-0.5 rounded-[var(--radius-control)] border border-line bg-sunken p-1.5">
          {VIZ_GROUPS.map((group) => {
            const expanded = group.id === openGroup;
            return (
              <div key={group.id} role="group" aria-labelledby={`${uid}-${group.id}`}>
                <button
                  type="button"
                  id={`${uid}-${group.id}`}
                  aria-expanded={expanded}
                  aria-controls={`${uid}-${group.id}-tiles`}
                  onClick={() => setPicked({ id: group.id, at: value })}
                  className="flex min-h-[32px] w-full items-center gap-2 rounded-[var(--radius-control)] px-1 text-left text-[12px] font-medium text-muted hover:text-ink"
                >
                  <Icon name={expanded ? "caretDown" : "chevronRight"} className="w-3 text-center text-[9px]" />
                  <span className="flex-1">{group.label}</span>
                  <span aria-hidden="true" className="text-[12px] font-normal tabular-nums">{group.types.length}</span>
                </button>
                {expanded && (
                  <div id={`${uid}-${group.id}-tiles`} className="grid grid-cols-2 gap-1.5 pb-1">
                    {group.types.map((type) => (
                      <label
                        key={type}
                        className="group relative flex min-h-[36px] cursor-pointer items-center gap-2 rounded-[var(--radius-control)] border border-line-strong bg-surface px-2.5 text-[13px] text-ink hover:bg-sunken has-[:checked]:border-accent-mark has-[:checked]:bg-accent-weak has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-1 has-[:focus-visible]:outline-accent-mark"
                      >
                        <input
                          type="radio"
                          name={`${uid}-viz`}
                          value={type}
                          checked={value === type}
                          onChange={() => onChange(type)}
                          className="sr-only"
                        />
                        <Icon name={VIZ_ICONS[type]} className="w-4 text-center text-[12px] text-accent-text" />
                        <span className="flex-1 leading-tight">{VIZ_LABELS[type]}</span>
                        {/* Selection is a tick as well as a tint, never colour alone. */}
                        <Icon name="check" className="text-[10px] text-accent-text opacity-0 group-has-[:checked]:opacity-100" />
                      </label>
                    ))}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
