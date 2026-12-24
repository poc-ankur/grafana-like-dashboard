/**
 * Where Help meets the app. Help knows what to say; this side knows where things
 * are, so it opens the panel, listens for "?", asks the assistant an example and
 * points at a control.
 *
 * Pointing changes no data. It only clears what is in the way: Help itself on a
 * screen too narrow for both, and an assistant that covers the whole page.
 */

import { useEffect, useState } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import { questionsFor, suggestionsFor } from "../features/ai/domain/suggestions";
import { HelpPanel } from "../features/help/pages/HelpPanel";
import type { HelpTopic } from "../features/help/domain/topics";
import { useScope } from "../shared/scope/scopeStore";
import { useMediaQuery } from "../shared/ui/useMediaQuery";
import { useCoach } from "../features/guide/data/coachStore";
import { useGuide } from "./guideStore";
import { point } from "./pointAt";
import { useUi } from "./uiStore";

/** Below this Help lies over the page. Matches where the assistant does too. */
export const HELP_OVERLAY_QUERY = "(max-width: 1179px)";

const TYPING = "input, textarea, select, [contenteditable=true]";

export function HelpHost() {
  const open = useGuide((s) => s.helpOpen);
  const at = useGuide((s) => s.helpAt);
  const openHelp = useGuide((s) => s.openHelp);
  const closeHelp = useGuide((s) => s.closeHelp);
  const tipsOff = useGuide((s) => s.tipsOff);
  const setTipsOff = useGuide((s) => s.setTipsOff);
  const dashView = useUi((s) => s.dashView);
  const fleetId = useScope((s) => s.fleetId);
  const overlay = useMediaQuery(HELP_OVERLAY_QUERY);
  const [missing, setMissing] = useState<string | null>(null);
  const navigate = useNavigate();
  const { pathname } = useLocation();

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== "?" || event.ctrlKey || event.metaKey || event.altKey) return;
      if (event.target instanceof Element && event.target.closest(TYPING)) return;
      // A dialog keeps the keyboard to itself.
      if (document.querySelector('[aria-modal="true"]')) return;
      event.preventDefault();
      openHelp("shortcuts");
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [openHelp]);

  if (!open) return null;

  const show = (topic: HelpTopic) => {
    const { target } = topic;
    if (!target) return;
    setMissing(null);
    if (!pathname.startsWith("/dashboards")) navigate("/dashboards");
    const ui = useUi.getState();
    // With the chat open its own box is the place to ask, so it stays.
    if (ui.assistantOpen && target !== "ask") {
      if (overlay) ui.closeAssistant();
      else ui.setAssistantExpanded(false);
    }
    if (overlay) closeHelp();
    point(target, () => {
      setMissing(topic.id);
      openHelp();
    });
  };

  return (
    <div data-dash-view={dashView} className="contents">
      <HelpPanel
        at={at}
        overlay={overlay}
        examples={[...questionsFor(fleetId), ...suggestionsFor(fleetId)]}
        onAsk={(prompt) => {
          if (overlay) closeHelp();
          if (!pathname.startsWith("/dashboards")) navigate("/dashboards");
          useUi.getState().openAssistant({ prompt });
        }}
        onShow={show}
        missing={missing}
        tipsOff={tipsOff}
        onTipsOff={setTipsOff}
        onWalk={() => {
          closeHelp();
          useCoach.getState().open();
        }}
        onClose={() => {
          setMissing(null);
          closeHelp();
        }}
      />
    </div>
  );
}
