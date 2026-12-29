/**
 * Command palette.
 *
 * Every action the toolbar offers is reachable from the keyboard here, which
 * is what makes the dashboard operable without a pointer. Opened with
 * Ctrl/Cmd-K or the header's button, for those without a keyboard; arrow keys
 * and Enter; Escape closes and returns focus.
 */

import { useEffect, useMemo, useRef, useState } from "react";
import { appHelp } from "../shared/help/appHelp";
import { useCoach } from "../features/guide/data/coachStore";
import { FLEETS } from "../shared/catalog/fleet";
import { RANGES } from "../shared/time";
import { useDashboard } from "../features/dashboards/data/dashboardsStore";
import { useScope } from "../shared/scope/scopeStore";
import { DASH_VIEWS } from "../features/dashboards/domain/panelSpec";
import { DASH_VIEW_LABELS } from "../features/dashboards/views/labels";
import { openDashboard } from "../features/dashboards/pages/openDashboard";
import { useGuide } from "./guideStore";
import { useUi } from "./uiStore";
import { useShowDashboard } from "../shared/ui/useShowDashboard";
import { SHOW_AUTO_FIT } from "./featureFlags";

interface Command {
  id: string;
  label: string;
  hint?: string;
  run: () => void;
}

export function CommandPalette() {
  const open = useUi((s) => s.paletteOpen);
  const setOpen = useUi((s) => s.setPaletteOpen);
  const usedFeature = useGuide((s) => s.used);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "k") {
        event.preventDefault();
        setOpen(!useUi.getState().paletteOpen);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [setOpen]);

  useEffect(() => {
    if (open) usedFeature("command-list");
  }, [open, usedFeature]);

  // Signing out takes the palette with it; it must not be waiting at the next sign-in.
  useEffect(() => () => setOpen(false), [setOpen]);

  // Mounted per opening, so each one starts with an empty filter.
  return open ? <PaletteDialog close={() => setOpen(false)} /> : null;
}

function PaletteDialog({ close }: { close: () => void }) {
  const [filter, setFilter] = useState("");
  const [index, setIndex] = useState(0);
  const inputRef = useRef<HTMLInputElement | null>(null);

  const setFleet = useScope((s) => s.setFleet);
  const setRange = useScope((s) => s.setRange);
  const setDevice = useScope((s) => s.setDevice);
  const toggleLive = useScope((s) => s.toggleLive);
  const toggleTheme = useUi((s) => s.toggleTheme);
  const toggleSidebar = useUi((s) => s.toggleSidebar);
  const setForcedFault = useUi((s) => s.setForcedFault);
  const requestAutoFit = useUi((s) => s.requestAutoFit);
  const setDashView = useUi((s) => s.setDashView);
  const openAssistant = useUi((s) => s.openAssistant);
  const openHelp = useGuide((s) => s.openHelp);
  const resetToSeed = useDashboard((s) => s.resetToSeed);
  const loadStress = useDashboard((s) => s.loadStressDashboard);
  const dashboards = useDashboard((s) => s.dashboards);
  const showDashboard = useShowDashboard();

  const commands = useMemo<Command[]>(
    () => [
      { id: "ask", label: "Ask the assistant", hint: "ask a question or describe a panel", run: () => openAssistant() },
      { id: "guide", label: "Walk me through the app", run: () => useCoach.getState().open() },
      { id: "what-is", label: "What is this? Point at something", run: () => appHelp()?.pick() },
      { id: "help", label: "Open help", hint: "how everything works", run: () => openHelp() },
      { id: "shortcuts", label: "Show keyboard shortcuts", hint: "?", run: () => openHelp("shortcuts") },
      ...dashboards.map((d) => ({
        id: `dash-${d.id}`,
        label: `Open dashboard: ${d.name}`,
        run: () => {
          openDashboard(d.id);
          showDashboard();
        },
      })),
      ...FLEETS.map((f) => ({
        id: `fleet-${f.id}`,
        label: `Switch to fleet ${f.name}`,
        hint: f.assumed ? `${f.size} devices · assumed tenant` : `${f.size} devices`,
        run: () => setFleet(f.id),
      })),
      ...RANGES.map((r) => ({ id: `range-${r.key}`, label: `Time range: ${r.label}`, run: () => setRange(r.key) })),
      ...DASH_VIEWS.map((v) => ({ id: `view-${v}`, label: `Dashboard view: ${DASH_VIEW_LABELS[v]}`, run: () => { setDashView(v); showDashboard(); } })),
      { id: "fleet-scope", label: "Back to all devices", run: () => setDevice(null) },
      { id: "live", label: "Toggle live updates", run: toggleLive },
      { id: "theme", label: "Toggle light and dark theme", run: toggleTheme },
      { id: "sidebar", label: "Collapse or expand the navigation", run: toggleSidebar },
      // Hidden with the Board's Auto-fit button; both come back via SHOW_AUTO_FIT.
      ...(SHOW_AUTO_FIT
        ? [{ id: "autofit", label: "Auto-fit panels to the page", hint: "no scrolling, stays readable", run: requestAutoFit }]
        : []),
      { id: "stress", label: "Demo: open a 24-panel speed test dashboard", hint: "to check speed", run: () => { loadStress(); showDashboard(); } },
      { id: "seed", label: "Reset this dashboard to how it started", run: resetToSeed },
      { id: "fault-slow", label: "Demo: make every panel load slowly", run: () => setForcedFault("slow") },
      { id: "fault-empty", label: "Demo: show every panel with no data", run: () => setForcedFault("empty") },
      { id: "fault-error", label: "Demo: show every panel as failed", run: () => setForcedFault("error") },
      { id: "fault-none", label: "Demo: show panels normally again", run: () => setForcedFault(null) },
    ],
    [dashboards, setFleet, setRange, setDevice, toggleLive, toggleTheme, toggleSidebar, loadStress, resetToSeed, setForcedFault, requestAutoFit, setDashView, openAssistant, openHelp, showDashboard],
  );

  const matches = useMemo(() => {
    const needle = filter.toLowerCase().trim();
    if (!needle) return commands;
    return commands.filter((c) => c.label.toLowerCase().includes(needle));
  }, [commands, filter]);

  useEffect(() => {
    const cameFrom = document.activeElement;
    inputRef.current?.focus();
    return () => {
      if (cameFrom instanceof HTMLElement) cameFrom.focus();
    };
  }, []);

  const choose = (command: Command | undefined) => {
    if (!command) return;
    command.run();
    close();
  };

  return (
    <div
      className="fixed inset-0 z-40 flex items-start justify-center bg-[rgba(11,11,11,0.3)] pt-[12vh]"
      onClick={close}
      role="presentation"
    >
      <div
        role="dialog"
        aria-label="Command palette"
        aria-modal="true"
        onClick={(event) => event.stopPropagation()}
        className="w-[min(520px,92vw)] overflow-hidden rounded-[12px] border border-line bg-surface shadow-[0_18px_50px_rgba(11,11,11,0.25)]"
      >
        <input
          ref={inputRef}
          value={filter}
          placeholder="Type a command…"
          aria-label="Command"
          aria-activedescendant={matches[index] ? `cmd-${matches[index]!.id}` : undefined}
          onChange={(e) => {
            setFilter(e.target.value);
            setIndex(0);
          }}
          onKeyDown={(event) => {
            if (event.key === "Escape") close();
            if (event.key === "ArrowDown") {
              event.preventDefault();
              setIndex((i) => Math.min(i + 1, matches.length - 1));
            }
            if (event.key === "ArrowUp") {
              event.preventDefault();
              setIndex((i) => Math.max(i - 1, 0));
            }
            if (event.key === "Enter") {
              event.preventDefault();
              choose(matches[index]);
            }
          }}
          className="w-full border-b border-line bg-surface px-4 py-3 text-[14px] text-ink outline-none placeholder:text-muted"
        />
        <ul role="listbox" aria-label="Commands" className="max-h-[320px] overflow-y-auto py-1">
          {matches.map((command, i) => (
            <li
              key={command.id}
              id={`cmd-${command.id}`}
              role="option"
              aria-selected={i === index}
              onMouseEnter={() => setIndex(i)}
              onClick={() => choose(command)}
              className={
                "flex cursor-pointer items-center justify-between gap-3 px-4 py-2 text-[13px] " +
                (i === index ? "bg-accent-weak text-ink" : "text-muted")
              }
            >
              <span>{command.label}</span>
              {command.hint && <span className="font-mono text-[12px] text-muted">{command.hint}</span>}
            </li>
          ))}
          {matches.length === 0 && <li className="px-4 py-3 text-[13px] text-muted">No matching command</li>}
        </ul>
      </div>
    </div>
  );
}
