/**
 * The guide outside a walkthrough: it answers "how do I…?" for the assistant,
 * explains whatever control the user picks, notices what they can already do,
 * and, at most once a visit, offers help to someone who seems stuck.
 */

import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import { useAssistant } from "../features/ai/data/assistantStore";
import { useCoach } from "../features/guide/data/coachStore";
import type { Skill } from "../features/guide/domain/lessons";
import { offerFor, repeated, type Offer, type Signs } from "../features/guide/domain/stuck";
import { BUTTON, PRIMARY } from "../features/guide/pages/buttons";
import { CoachCard } from "../features/guide/pages/CoachCard";
import { useDashboard } from "../features/dashboards/data/dashboardsStore";
import { registerAppHelp } from "../shared/help/appHelp";
import { LESSON_IDS, type LessonId } from "../shared/help/guideIds";
import { useScope } from "../shared/scope/scopeStore";
import { useGuide } from "./guideStore";
import { answer, answerFor, describe, topic, type Picked } from "./guideAnswers";
import { point } from "./pointAt";
import { useUi } from "./uiStore";

/** How often an ordinary page is checked for a panel with nothing to show. */
export const BROKEN_CHECK_MS = 2000;
/** A search counts once the typing has stopped. */
export const SEARCH_SETTLE_MS = 1000;

function startLesson(lessonId: string): void {
  const coach = useCoach.getState();
  if (lessonId === "taster" || !(LESSON_IDS as readonly string[]).includes(lessonId)) return coach.open();
  coach.begin([lessonId as LessonId]);
}

export function GuideAssist({ overlay }: { overlay: boolean }) {
  const phase = useCoach((s) => s.phase);
  const offersOff = useCoach((s) => s.offersOff);
  const tipsOff = useGuide((s) => s.tipsOff);
  const dashView = useUi((s) => s.dashView);
  const navigate = useNavigate();
  const { pathname } = useLocation();
  const [picking, setPicking] = useState(false);
  const [picked, setPicked] = useState<Picked | null>(null);
  const [offer, setOffer] = useState<Offer | null>(null);
  const offered = useRef(false);

  const show = useCallback(
    (topicId: string) => {
      const target = topic(topicId)?.target;
      if (!target) return;
      if (!pathname.startsWith("/dashboards")) navigate("/dashboards");
      const ui = useUi.getState();
      if (ui.assistantOpen && target !== "ask") {
        if (overlay) ui.closeAssistant();
        else ui.setAssistantExpanded(false);
      }
      point(target, () => useGuide.getState().openHelp());
    },
    [navigate, overlay, pathname],
  );

  const pick = useCallback(() => {
    if (overlay) useUi.getState().closeAssistant();
    else useUi.getState().setAssistantExpanded(false);
    useGuide.getState().closeHelp();
    setPicked(null);
    setPicking(true);
  }, [overlay]);

  useEffect(() => {
    registerAppHelp({ answer, byId: answerFor, show, start: startLesson, walk: () => useCoach.getState().open(), pick });
    return () => registerAppHelp(null);
  }, [show, pick]);

  // While picking, a press names a control and does not work it.
  useEffect(() => {
    if (!picking) return;
    const swallow = (event: Event) => {
      const from = event.target;
      if (!(from instanceof Element) || from.closest("[data-guide-card]")) return;
      event.preventDefault();
      event.stopPropagation();
      if (event.type !== "click") return;
      const found = describe(from);
      if (!found) return;
      setPicked(found);
      setPicking(false);
    };
    const cancel = (event: KeyboardEvent) => {
      if (event.key === "Escape") setPicking(false);
    };
    const kinds = ["pointerdown", "mousedown", "click"] as const;
    kinds.forEach((kind) => document.addEventListener(kind, swallow, true));
    document.addEventListener("keydown", cancel, true);
    return () => {
      kinds.forEach((kind) => document.removeEventListener(kind, swallow, true));
      document.removeEventListener("keydown", cancel, true);
    };
  }, [picking]);

  // What the user does by themselves, so a walkthrough does not teach it again.
  useEffect(() => {
    const learn = (skill: Skill) => {
      if (useCoach.getState().phase === "off") useCoach.getState().learned(skill);
    };
    const onClick = (event: Event) => {
      if (!(event.target instanceof Element)) return;
      const name = event.target.closest<HTMLElement>("[data-help]")?.dataset.help;
      if (name === "range" && event.target.closest("button")) learn("range");
      if (name === "silent" || name === "expand" || name === "investigate") learn(name);
      if (event.target.closest('[data-guide="undo"]')) learn("undo");
      // After the view has changed.
      if (name === "views") window.setTimeout(() => learn(`view-${useUi.getState().dashView}`), 0);
    };
    // Picked from a list the control draws itself, so read from the scope.
    const stopScope = useScope.subscribe((now, was) => {
      if (now.deviceId && now.deviceId !== was.deviceId) learn("device");
    });
    document.addEventListener("click", onClick, true);
    return () => {
      document.removeEventListener("click", onClick, true);
      stopScope();
    };
  }, []);

  const watching = phase === "off" && !offersOff && !tipsOff;

  useEffect(() => {
    if (!watching) return;
    const raise = (signs: Partial<Signs>) => {
      // One a visit, and never on top of the welcome cards or a tip.
      if (offered.current || useGuide.getState().welcome || useGuide.getState().tip) return;
      const next = offerFor({ addedThenDeletedMs: null, brokenMs: 0, repeatedSearch: null, ...signs });
      if (!next) return;
      offered.current = true;
      setOffer(next);
    };

    const born = new Map<string, number>();
    const stopDashboard = useDashboard.subscribe((state, before) => {
      if (state.practice || state.dashboard.id !== before.dashboard.id) return;
      const had = new Set(before.dashboard.panels.map((p) => p.id));
      const has = new Set(state.dashboard.panels.map((p) => p.id));
      has.forEach((id) => had.has(id) || born.set(id, Date.now()));
      had.forEach((id) => {
        const at = born.get(id);
        if (!has.has(id) && at !== undefined) raise({ addedThenDeletedMs: Date.now() - at });
      });
    });

    let brokenSince: number | null = null;
    const timer = window.setInterval(() => {
      const broken = document.querySelector('[data-panel-state="error"], [data-panel-state="empty"]') !== null;
      brokenSince = broken ? (brokenSince ?? Date.now()) : null;
      if (brokenSince !== null) raise({ brokenMs: Date.now() - brokenSince });
    }, BROKEN_CHECK_MS);

    let searches: readonly string[] = [];
    let settle = 0;
    const onSearch = (event: Event) => {
      const box = event.target;
      if (!(box instanceof HTMLInputElement) || box.getAttribute("aria-label") !== "Search help") return;
      window.clearTimeout(settle);
      settle = window.setTimeout(() => {
        const next = repeated(searches, box.value);
        searches = next.searches;
        if (next.again) raise({ repeatedSearch: next.again });
      }, SEARCH_SETTLE_MS);
    };
    document.addEventListener("input", onSearch, true);

    return () => {
      stopDashboard();
      window.clearInterval(timer);
      window.clearTimeout(settle);
      document.removeEventListener("input", onSearch, true);
    };
  }, [watching]);

  const card = (title: string, close: () => void, children: ReactNode) => (
    <div data-dash-view={dashView} data-guide-card className="contents">
      <CoachCard corner="bottom-left" title={title} onClose={close} onEscape={close}>
        {children}
      </CoachCard>
    </div>
  );

  if (picking)
    return card("What is this?", () => setPicking(false), <p className="mt-1 text-[13px] leading-relaxed">Select any control or panel. Nothing will be changed. Press Escape to cancel.</p>);

  if (picked)
    return card(
      picked.title,
      () => setPicked(null),
      <>
        <p className="mt-1 text-[13px] leading-relaxed">{picked.text}</p>
        <div className="mt-2 flex flex-wrap gap-2">
          {picked.panelId && (
            <button
              type="button"
              className={PRIMARY}
              onClick={() => {
                useUi.getState().openAssistant({ investigate: picked.panelId! });
                setPicked(null);
              }}
            >
              What do its readings say?
            </button>
          )}
          <button type="button" className={BUTTON} onClick={pick}>
            Pick another
          </button>
        </div>
      </>,
    );

  if (offer && phase === "off")
    return card(
      "Guide",
      () => setOffer(null),
      <>
        <p role="status" className="mt-1 text-[13px] leading-relaxed">
          {offer.text}
        </p>
        <div className="mt-2 flex flex-wrap gap-2">
          <button
            type="button"
            className={PRIMARY}
            onClick={() => {
              setOffer(null);
              if (offer.lessonId) return startLesson(offer.lessonId);
              useUi.getState().openAssistant();
              if (offer.topicId) void useAssistant.getState().explain(offer.topicId);
            }}
          >
            Yes, show me
          </button>
          <button type="button" className={BUTTON} onClick={() => setOffer(null)}>
            Not now
          </button>
          <button
            type="button"
            className={BUTTON}
            onClick={() => {
              setOffer(null);
              useCoach.getState().setOffersOff();
            }}
          >
            Don't offer again
          </button>
        </div>
      </>,
    );

  return null;
}
