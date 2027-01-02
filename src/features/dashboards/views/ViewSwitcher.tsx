/**
 * Switches which of the four Dashboards layout styles is showing. Lives in
 * the primary sidebar, nested under "Dashboards" — the same list idiom the
 * reference mocks use for a dashboard tree (Platform / Checkout service,
 * Payments, Inventory) — rather than a segmented control in the page header,
 * so it reads as navigation, not a page-local toggle.
 *
 * Styled with the shell's own existing `nav-link`/`nav-link-active` classes
 * (index.css) rather than the Dashboards token system: the shell, nav, login
 * and command palette stay exactly as they were (see docs/ui-revamp-plan.md
 * §3.1) — only Dashboards' own chrome and panels get a style per view.
 */

import { useGuide } from "../../../app/guideStore";
import { useUi } from "../../../app/uiStore";
import { helpTarget } from "../../../shared/help/targets";
import { useShowDashboard } from "../../../shared/ui/useShowDashboard";
import { DASH_VIEWS } from "../domain/panelSpec";
import { DASH_VIEW_HINTS, DASH_VIEW_LABELS } from "./labels";
import { Icon, type IconName } from "../../../shared/ui/Icon";

const VIEW_ICONS: Record<(typeof DASH_VIEWS)[number], IconName> = {
  orbit: "orbit",
  ledger: "ledger",
  topology: "topology",
  board: "board",
};

export function ViewSwitcher({ onPick }: { onPick?: () => void }) {
  const dashView = useUi((s) => s.dashView);
  const setDashView = useUi((s) => s.setDashView);
  const setAssistantExpanded = useUi((s) => s.setAssistantExpanded);

  const noticed = useGuide((s) => s.noticed);
  const showDashboard = useShowDashboard();

  return (
    <div {...helpTarget("views")} className="dash-view-list" role="group" aria-label="Dashboard view">
      {DASH_VIEWS.map((view) => (
        <button
          key={view}
          type="button"
          aria-pressed={dashView === view}
          aria-current={dashView === view ? "true" : undefined}
          // Scopes this view's own accent colour (viewPalettes.css) to its nav
          // entry, so the selected marker matches the page it opens.
          data-dash-view={view}
          aria-describedby={`view-hint-${view}`}
          title={`${DASH_VIEW_LABELS[view]} · ${DASH_VIEW_HINTS[view]}`}
          onClick={() => {
            if (view !== dashView) noticed("view-changed");
            setDashView(view);
            // The assistant's full view would hide what was just chosen.
            setAssistantExpanded(false);
            showDashboard();
            onPick?.();
          }}
          className={dashView === view ? "nav-link nav-link-active dash-view-link dash-view-link-active" : "nav-link dash-view-link"}
        >
          <Icon name={VIEW_ICONS[view]} />
          <span className="rail-label">
            {DASH_VIEW_LABELS[view]}
            {/* The button's description, not part of its name. */}
            <span id={`view-hint-${view}`} aria-hidden="true" className="nav-hint">
              {DASH_VIEW_HINTS[view]}
            </span>
          </span>
        </button>
      ))}
    </div>
  );
}
