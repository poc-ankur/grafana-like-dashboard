/**
 * UI store — theme and demo controls.
 *
 * Theme is applied as data-theme on <html> so the token file switches in one
 * place. Persisted to localStorage only (a single scalar); dashboards and panel
 * specs go to IndexedDB in Phase 1, where migrations matter.
 */

import { create } from "zustand";
import { setFaults } from "../shared/query/queryClient";
import { DASH_VIEWS, type DashView } from "../features/dashboards/domain/panelSpec";

export type Theme = "light" | "dark";
export type ForcedFault = "error" | "empty" | "slow" | null;

export const THEME_KEY = "byteprism.theme";
const DASH_VIEW_KEY = "byteprism.dashView";

/** Light unless the user has chosen otherwise. Not the OS preference: the app
 *  is light by product decision (the outdoor tablet persona reads dark-on-light
 *  better), and a user who wants dark picks it once and it is remembered.
 *  index.html runs the same rule before first paint, so nothing flashes. */
export function resolveInitialTheme(stored: string | null): Theme {
  return stored === "dark" ? "dark" : "light";
}

function initialTheme(): Theme {
  return resolveInitialTheme(localStorage.getItem(THEME_KEY));
}

function apply(theme: Theme): void {
  document.documentElement.setAttribute("data-theme", theme);
}

/** Board — today's behaviour — so nobody's dashboard changes on first load
 *  after this ships (docs/ui-revamp-plan.md §1). */
const DEFAULT_DASH_VIEW: DashView = "board";

function initialDashView(): DashView {
  const stored = localStorage.getItem(DASH_VIEW_KEY);
  return stored && (DASH_VIEWS as readonly string[]).includes(stored) ? (stored as DashView) : DEFAULT_DASH_VIEW;
}

const SIDEBAR_KEY = "byteprism.sidebarCollapsed";

/** What opened the assistant: a first message to send, the New panel button, or
 *  Investigate on a panel. */
export interface AssistantRequest {
  prompt?: string;
  /** The id of the panel to investigate. */
  investigate?: string;
  newPanel?: boolean;
}

interface UiState {
  theme: Theme;
  /** The user's choice to shrink the sidebar to its icon rail. Narrow screens
   *  force the rail regardless (AppShell), without touching this preference. */
  sidebarCollapsed: boolean;
  setSidebarCollapsed: (collapsed: boolean) => void;
  toggleSidebar: () => void;
  forcedFault: ForcedFault;
  /** Which of the four Dashboards layout styles is showing. URL-synced by
   *  app/useDashViewUrlSync.ts, the same way scope is synced by the scope
   *  feature's own hook — kept separate because this is app-wide UI state,
   *  not scope. */
  dashView: DashView;
  /** Bumped to ask the grid to auto-fit. The grid owns the viewport
   *  measurement the fit needs, so this is a request, not the fit itself —
   *  same shape as scope.tick asking panels to refetch. */
  autoFitRequest: number;
  /** The side chat. Not remembered between visits: its conversations are, but a
   *  reload should open on the dashboard. */
  assistantOpen: boolean;
  /** The chat takes the whole page, with its history beside it. */
  assistantExpanded: boolean;
  setAssistantExpanded: (expanded: boolean) => void;
  /** Waiting for the chat to pick up. The chat loads on first use, so whatever
   *  opened it cannot hand this over directly. */
  assistantRequest: AssistantRequest | null;
  openAssistant: (request?: AssistantRequest) => void;
  closeAssistant: () => void;
  /** Reads the waiting request and clears it, so it is acted on once. */
  takeAssistantRequest: () => AssistantRequest | null;
  /** The command list. Here and not in the palette, so the header's button can open it too. */
  paletteOpen: boolean;
  setPaletteOpen: (open: boolean) => void;
  setTheme: (theme: Theme) => void;
  toggleTheme: () => void;
  setForcedFault: (fault: ForcedFault) => void;
  requestAutoFit: () => void;
  setDashView: (view: DashView) => void;
}

export const useUi = create<UiState>((set, get) => {
  const theme = initialTheme();
  apply(theme);

  return {
    theme,
    sidebarCollapsed: localStorage.getItem(SIDEBAR_KEY) === "1",
    setSidebarCollapsed: (collapsed) => {
      localStorage.setItem(SIDEBAR_KEY, collapsed ? "1" : "0");
      set({ sidebarCollapsed: collapsed });
    },
    toggleSidebar: () => get().setSidebarCollapsed(!get().sidebarCollapsed),
    forcedFault: null,
    dashView: initialDashView(),
    autoFitRequest: 0,
    assistantOpen: false,
    assistantExpanded: false,
    setAssistantExpanded: (expanded) => set({ assistantExpanded: expanded }),
    assistantRequest: null,
    openAssistant: (request = {}) => set({ assistantOpen: true, assistantRequest: request }),
    closeAssistant: () => set({ assistantOpen: false, assistantExpanded: false, assistantRequest: null }),
    takeAssistantRequest: () => {
      const request = get().assistantRequest;
      if (request) set({ assistantRequest: null });
      return request;
    },
    paletteOpen: false,
    setPaletteOpen: (open) => set({ paletteOpen: open }),
    setTheme: (next) => {
      apply(next);
      localStorage.setItem(THEME_KEY, next);
      set({ theme: next });
    },
    toggleTheme: () => get().setTheme(get().theme === "light" ? "dark" : "light"),
    setForcedFault: (fault) => {
      setFaults({ forced: fault });
      set({ forcedFault: fault });
    },
    requestAutoFit: () => set((s) => ({ autoFitRequest: s.autoFitRequest + 1 })),
    setDashView: (view) => {
      localStorage.setItem(DASH_VIEW_KEY, view);
      set({ dashView: view });
    },
  };
});
