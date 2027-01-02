/**
 * Where the assistant meets the dashboard. This side owns the panels, so it
 * hands the assistant exactly what it may do with them: draw a preview, add,
 * update, open the editor, and point at a panel. Kept out of DashboardPage so a
 * panel edit re-renders the chat and not the whole page.
 */

import { useCallback, useEffect, useMemo, useState } from "react";
import { useGuide } from "../../../app/guideStore";
import { findHelpTarget } from "../../../shared/help/targets";
import { useUi } from "../../../app/uiStore";
import { arriveAt } from "../../../shared/ui/arrive";
import { useDashboard } from "../data/dashboardsStore";
import type { PanelSpec } from "../domain/panelSpec";
import { useScope } from "../../../shared/scope/scopeStore";
import type { RangeKey } from "../../../shared/time";
import type { AssistantDockProps } from "../../ai/pages/AssistantDock";
import { openDashboard } from "./openDashboard";
import { Panel } from "./Panel";

const loadDock = () => import("../../ai/pages/AssistantDock").then((m) => m.AssistantDock);
type Dock = Awaited<ReturnType<typeof loadDock>>;
/** Fetched this long after the page appears: late enough not to compete with the
 *  first charts, early enough that opening the chat does not wait on a download. */
const PRELOAD_MS = 3000;

const renderPreview = (spec: PanelSpec, range: RangeKey | null) => <Panel key={spec.id} spec={spec} fill urgent preview={{ range }} />;

/** The grid is off the page during the full view, and measures itself before it
 *  draws, so the panel can be a few frames away. */
const SHOW_FRAMES = 30;

function showPanel(panelId: string, frames = SHOW_FRAMES) {
  requestAnimationFrame(() => {
    const panel = document.querySelector<HTMLElement>(`[data-panel-id="${CSS.escape(panelId)}"]`);
    if (panel) arriveAt(panel);
    else if (frames > 0) showPanel(panelId, frames - 1);
  });
}

/** What a message may do. Each goes through the same function as the control it
 *  stands for, so asking and clicking cannot come to differ. */
const can: AssistantDockProps["can"] = {
  go: (place) => {
    useGuide.getState().used("type-to-move");
    if (place.dashboardId !== useDashboard.getState().activeId) openDashboard(place.dashboardId);
    const scope = useScope.getState();
    if (place.fleetId !== scope.fleetId) scope.setFleet(place.fleetId);
    // After the project, which clears both.
    scope.setRegion(place.region);
    scope.setDevice(place.deviceId);
    scope.setRange(place.range);
    if (place.view !== useUi.getState().dashView) useUi.getState().setDashView(place.view);
  },
  remove: (panelId) => useDashboard.getState().removePanel(panelId),
  putBack: (removed) => {
    const back = useDashboard.getState().restorePanel(removed);
    if (back && !useUi.getState().assistantExpanded) showPanel(removed.spec.id);
    return back;
  },
  // Its places in each view and its id stay the saved panel's own.
  update: (id, { title, viz, query, options, meta }) => useDashboard.getState().updatePanel(id, { title, viz, query, options, meta }),
};

function added(spec: PanelSpec) {
  useDashboard.getState().addPanel(spec);
  // Only where panels can be moved: a narrow page stacks them.
  if (findHelpTarget("move-panel")) useGuide.getState().noticed("panel-added");
}

export function AssistantHost({ overlay }: { overlay: boolean }) {
  const open = useUi((s) => s.assistantOpen);
  const dashView = useUi((s) => s.dashView);
  const close = useUi((s) => s.closeAssistant);
  const panels = useDashboard((s) => s.dashboard.panels);
  const editing = useDashboard((s) => s.editingPanelId !== null);
  const activeId = useDashboard((s) => s.activeId);
  const saved = useDashboard((s) => s.dashboards);
  const dashboards = useMemo(() => saved.map((d) => ({ id: d.id, name: d.name, projectId: d.projectId ?? null })), [saved]);
  const setEditing = useDashboard((s) => s.setEditing);

  // Plain state and not React.lazy: React shows a lazy component at its lowest
  // priority, and a board of panels still loading held that back for over ten
  // seconds after the code had arrived.
  const [AssistantDock, setDock] = useState<Dock | null>(null);
  const [failed, setFailed] = useState(false);
  const load = useCallback(() => {
    loadDock().then(
      (dock) => {
        setFailed(false);
        setDock(() => dock);
      },
      () => setFailed(true),
    );
  }, []);
  useEffect(() => {
    if (AssistantDock) return;
    const timer = window.setTimeout(load, open ? 0 : PRELOAD_MS);
    return () => window.clearTimeout(timer);
  }, [AssistantDock, open, load]);

  if (!open) return null;
  return (
    // Outside the page's own element, so it needs the view's accent named here.
    <div data-dash-view={dashView}>
      {AssistantDock ? (
        <AssistantDock
          panels={panels}
          dashboards={dashboards}
          dashboardId={activeId}
          can={can}
          overlay={overlay}
          covered={editing}
          renderPreview={renderPreview}
          onAdd={added}
          onEdit={setEditing}
          onShow={(id) => showPanel(id)}
        />
      ) : (
        <div className={"fixed inset-y-0 right-0 z-20 border-l border-line bg-canvas p-4 text-[13px] " + (overlay ? "left-[64px] max-sm:left-0" : "w-[380px]")}>
          <p role="status" className="text-muted">
            {failed ? "The assistant couldn't load. Check your connection and try again." : "Opening the assistant…"}
          </p>
          {failed && (
            <div className="mt-3 flex gap-2">
              <button
                type="button"
                onClick={() => {
                  setFailed(false);
                  load();
                }}
                className="min-h-[36px] rounded-[var(--radius-control)] bg-accent px-3 font-medium text-accent-ink"
              >
                Try again
              </button>
              <button type="button" onClick={close} className="min-h-[36px] rounded-[var(--radius-control)] border border-line-strong bg-surface px-3 text-ink">
                Close
              </button>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
