/**
 * The first visit: what a newcomer can do here, in three short cards.
 *
 * Part of the page and not a dialog over it. The dashboard stays in view and
 * works at once, so there is nothing to get past, and ignoring it is a fine
 * answer. Shown once per browser (guideStore).
 */

import { useEffect } from "react";
import { Icon, type IconName } from "../shared/ui/Icon";
import { useCoach } from "../features/guide/data/coachStore";
import { useGuide } from "./guideStore";

const CARDS: readonly { icon: IconName; title: string; text: string }[] = [
  { icon: "sparkle", title: "Ask", text: "Type a question or describe a panel in the box below. You see a preview before anything is added." },
  { icon: "eye", title: "Read", text: "Amber and red mean a limit was reached. Devices that stopped reporting are counted at the foot of each panel, not hidden." },
  { icon: "edit", title: "Change", text: "Use the three dots on a panel to edit or remove it. Drag its header to move it. You can undo a delete." },
];

export function Welcome() {
  const welcome = useGuide((s) => s.welcome);
  const shown = useGuide((s) => s.welcomeShown);
  const dismiss = useGuide((s) => s.dismissWelcome);
  const openHelp = useGuide((s) => s.openHelp);

  useEffect(() => {
    if (welcome) shown();
  }, [welcome, shown]);

  if (!welcome) return null;

  const skip = () => {
    // The button goes with the cards, so focus moves on to what they were above.
    const dashboard = document.getElementById("dashboard");
    if (dashboard) {
      dashboard.tabIndex = -1;
      dashboard.focus({ preventScroll: true });
    }
    dismiss();
  };

  return (
    <section aria-labelledby="welcome-title" className="mx-5 mt-4 rounded-[var(--radius-panel)] border border-line-strong bg-surface p-4">
      <div className="flex flex-wrap items-center gap-2">
        <h2 id="welcome-title" className="min-w-0 flex-1 text-[15px] font-semibold">
          Welcome to BytePrism
        </h2>
        <button
          type="button"
          onClick={() => {
            useCoach.getState().open();
            dismiss();
          }}
          className="min-h-[36px] rounded-[var(--radius-control)] border border-accent bg-surface px-3 text-[13px] font-medium text-accent-text hover:bg-sunken"
        >
          Walk me through it
        </button>
        <button
          type="button"
          onClick={() => {
            openHelp();
            dismiss();
          }}
          className="min-h-[36px] rounded-[var(--radius-control)] border border-line-strong bg-surface px-3 text-[13px] font-medium text-ink hover:bg-sunken"
        >
          Open Help
        </button>
        <button type="button" onClick={skip} className="min-h-[36px] rounded-[var(--radius-control)] bg-accent px-3 text-[13px] font-medium text-accent-ink hover:opacity-90">
          Got it
        </button>
      </div>
      <ul className="mt-3 grid gap-3 sm:grid-cols-3">
        {CARDS.map((card) => (
          <li key={card.title} className="rounded-[var(--radius-control)] bg-sunken p-3">
            <h3 className="flex items-center gap-2 text-[13px] font-semibold">
              <Icon name={card.icon} className="text-[12px] text-accent-text" />
              {card.title}
            </h3>
            <p className="mt-1 text-[13px] leading-relaxed text-muted">{card.text}</p>
          </li>
        ))}
      </ul>
    </section>
  );
}
