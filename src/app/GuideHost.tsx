/**
 * Where the guide meets the app. The guide holds the lessons; this side knows
 * what the app is showing, opens the practice copy and puts everything back, and
 * answers "how do I…?" for the assistant.
 */

import { useCallback, useEffect, useRef, useState } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import { useAssistant } from "../features/ai/data/assistantStore";
import { useDashboard } from "../features/dashboards/data/dashboardsStore";
import { useCoach } from "../features/guide/data/coachStore";
import { GOALS, lessonById, type Screen, type Step } from "../features/guide/domain/lessons";
import { stepAt } from "../features/guide/domain/progress";
import { MISSES, STUCK_MS } from "../features/guide/domain/stuck";
import { cornerFor, type Box } from "../features/guide/domain/placement";
import { BUTTON, PRIMARY } from "../features/guide/pages/buttons";
import { CoachCard } from "../features/guide/pages/CoachCard";
import { Spotlight } from "../features/guide/pages/Spotlight";
import { useScope } from "../shared/scope/scopeStore";
import { useGuide } from "./guideStore";
import { readScreen } from "./readScreen";
import { useUi } from "./uiStore";
import { unfoldFor } from "../shared/help/targets";

/** How often the page is looked at while a step waits. */
export const WATCH_MS = 250;
/** How long "Done" shows before the next step. */
export const DONE_MS = 900;

/** The first match that is drawn and on screen, else the first drawn one. */
function find(selector: string): HTMLElement | null {
  const all = [...document.querySelectorAll<HTMLElement>(selector)].filter((el) => (el.checkVisibility ? el.checkVisibility({ visibilityProperty: true }) : true));
  return (
    all.find((el) => {
      const r = el.getBoundingClientRect();
      return r.top >= 0 && r.bottom <= window.innerHeight;
    }) ??
    all[0] ??
    null
  );
}

/** Looked for by name each time: a redrawn control is a new element. */
function boxOf(el: HTMLElement): Box {
  const r = el.getBoundingClientRect();
  return { top: r.top, left: r.left, width: r.width, height: r.height };
}

interface Seen {
  key: string;
  box: Box | null;
  missing: boolean;
  done: boolean;
  hint: boolean;
}
const BLANK: Seen = { key: "", box: null, missing: false, done: false, hint: false };

/** What the user had before practising. */
interface Kept {
  fleetId: string;
  region: string | null;
  deviceId: string | null;
  range: ReturnType<typeof useScope.getState>["range"];
  view: ReturnType<typeof useUi.getState>["dashView"];
  theme: ReturnType<typeof useUi.getState>["theme"];
}

function startPractice(): Kept {
  const { fleetId, region, deviceId, range } = useScope.getState();
  const { dashView: view, theme } = useUi.getState();
  useDashboard.getState().startPractice();
  useAssistant.getState().startPractice();
  return { fleetId, region, deviceId, range, view, theme };
}

function endPractice(kept: Kept): void {
  useAssistant.getState().endPractice();
  useDashboard.getState().endPractice();
  const scope = useScope.getState();
  scope.setFleet(kept.fleetId);
  // After the project, which clears both.
  scope.setRegion(kept.region);
  scope.setDevice(kept.deviceId);
  scope.setRange(kept.range);
  useUi.getState().setDashView(kept.view);
  useUi.getState().setTheme(kept.theme);
}

export function GuideHost({ overlay }: { overlay: boolean }) {
  const phase = useCoach((s) => s.phase);
  const at = useCoach((s) => s.at);
  const resume = useCoach((s) => s.progress.resume);
  const skipped = useCoach((s) => s.skipped);
  const practising = useDashboard((s) => s.practice !== null);
  const dashView = useUi((s) => s.dashView);
  const assistantOpen = useUi((s) => s.assistantOpen);
  const navigate = useNavigate();
  const { pathname } = useLocation();
  const kept = useRef<Kept | null>(null);
  const step: Step | undefined = phase === "step" && at ? stepAt(at) : undefined;
  const lesson = at ? lessonById(at.queue[at.lesson]!) : undefined;
  const key = at ? `${at.queue[at.lesson]}/${at.step}` : "";
  const walking = phase === "step" || phase === "finished";

  // What has been seen of one step; a new step starts blank.
  const [seen, setSeen] = useState<Seen>(BLANK);
  const { box, missing, done, hint } = seen.key === key ? seen : BLANK;
  const note = useCallback((of: string, patch: Partial<Seen>) => setSeen((was) => ({ ...(was.key === of ? was : BLANK), ...patch, key: of })), []);

  const leave = useCallback(() => {
    if (kept.current) endPractice(kept.current);
    kept.current = null;
  }, []);

  // Practice lasts exactly as long as the walkthrough.
  useEffect(() => {
    if (walking && !kept.current) {
      if (!pathname.startsWith("/dashboards")) navigate("/dashboards");
      useGuide.getState().dismissWelcome();
      useGuide.getState().closeHelp();
      useGuide.getState().dismissTip();
      kept.current = startPractice();
    } else if (!walking) leave();
  }, [walking, leave, navigate, pathname]);
  useEffect(() => () => leave(), [leave]);

  // Opening another dashboard ends practice from underneath: stop, keeping the place.
  useEffect(() => {
    // Read now: practice may have begun in this same commit.
    if (walking && kept.current && !useDashboard.getState().practice) useCoach.getState().end();
  }, [walking, practising]);

  // The assistant is open for the steps that happen in it, and out of the way otherwise.
  const chat = step?.chat === true;
  useEffect(() => {
    if (!step) return;
    const ui = useUi.getState();
    if (chat) ui.openAssistant();
    else ui.closeAssistant();
    // Only on a new step: "Show chat" must be able to open it again.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, chat]);

  useEffect(() => {
    if (!step) return;
    // Read at once, so that nothing the user does quickly is missed.
    const start: Screen = readScreen();
    let looks = 0;
    let finished = false;
    let next = 0;
    let scrolled = false;
    let unfolded = false;
    const look = () => {
      looks++;
      const el = step.target ? find(step.target) : null;
      // Once a step: the user may close what was opened, and it must stay closed.
      if (!el && step.target && !unfolded) unfolded = unfoldFor(step.target);
      if (el && !scrolled) {
        scrolled = true;
        el.scrollIntoView?.({ block: "nearest" });
      }
      note(key, { box: el ? boxOf(el) : null, missing: !el && step.target !== undefined && looks > 8 });
      if (finished || !step.done?.(readScreen(), start)) return;
      finished = true;
      note(key, { done: true });
      if (step.skill) useCoach.getState().learned(step.skill);
      next = window.setTimeout(() => useCoach.getState().next(), DONE_MS);
    };
    const timer = window.setInterval(look, WATCH_MS);

    // Stuck: nothing for a while shows the hint, and so do presses elsewhere.
    const stuck = window.setTimeout(() => note(key, { hint: true }), STUCK_MS);
    let misses = 0;
    const press = (event: Event) => {
      if (!(event.target instanceof Element) || !step.target) return;
      if (event.target.closest(`${step.target}, [aria-label="Guide"], [role="note"]`)) return;
      if (++misses < MISSES) return;
      misses = 0;
      find(step.target)?.scrollIntoView?.({ block: "nearest" });
      note(key, { hint: true });
    };
    document.addEventListener("click", press, true);
    return () => {
      window.clearTimeout(stuck);
      document.removeEventListener("click", press, true);
      window.clearInterval(timer);
      window.clearTimeout(next);
    };
    // The step is named by its key.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, phase]);

  if (phase === "off") return null;

  const end = () => useCoach.getState().end();
  const corner = cornerFor(box, { width: window.innerWidth, height: window.innerHeight });
  // With the chat covering the page, only its own steps can be seen.
  const hidden = overlay && assistantOpen && !chat;

  return (
    <div data-dash-view={dashView} className="contents">
      {walking && (
        <p role="note" className="fixed top-2 left-1/2 z-50 max-sm:top-[60px] flex -translate-x-1/2 items-center gap-3 rounded-full border border-line-strong bg-surface py-1 pr-1 pl-3 text-[12px] whitespace-nowrap text-ink shadow-md">
          Practice copy: your dashboard is not changed
          <button type="button" onClick={end} className="min-h-[28px] rounded-full bg-sunken px-3 font-medium">
            End practice
          </button>
        </p>
      )}
      {box && step && !hidden && <Spotlight box={box} gesture={step.gesture} />}

      {phase === "choose" && (
        <CoachCard corner="bottom-left" title="Guide" onClose={end} onEscape={end}>
          <p className="mt-1 text-[13px] leading-relaxed">What brings you here? You practise on a copy, so nothing of yours changes.</p>
          <ul className="mt-2 flex flex-col gap-1.5">
            {resume && (
              <li>
                <button type="button" autoFocus onClick={() => useCoach.getState().begin(resume.queue, resume.lesson, resume.step)} className={PRIMARY + " w-full"}>
                  Carry on where we stopped
                </button>
              </li>
            )}
            {GOALS.map((goal) => (
              <li key={goal.id}>
                <button type="button" onClick={() => useCoach.getState().begin(goal.lessons)} className={BUTTON + " w-full"}>
                  {goal.label}
                </button>
              </li>
            ))}
          </ul>
          <button type="button" onClick={() => useCoach.getState().forget()} className="mt-2 min-h-[32px] text-[12px] text-muted underline hover:text-ink">
            Teach me everything again
          </button>
        </CoachCard>
      )}

      {step && lesson && at && (
        <CoachCard corner={corner} title={`${lesson.title} · ${at.step + 1} of ${lesson.steps.length}`} onClose={end}>
          {skipped > 0 && <p className="mt-1 text-[12px] text-muted">Skipped what you can already do.</p>}
          <p aria-live="polite" className="mt-1 text-[13px] leading-relaxed">
            {done ? "Done." : step.text}
          </p>
          {missing && !done && <p className="mt-1 text-[12px] text-muted">That control is not on this page just now. You can skip this step.</p>}
          {hint && !done && <p className="mt-1 text-[12px] text-muted">{step.hint}</p>}
          <div className="mt-2 flex flex-wrap gap-2">
            {(at.step > 0 || at.lesson > 0) && (
              <button type="button" onClick={() => useCoach.getState().back()} className={BUTTON}>
                Back
              </button>
            )}
            <button type="button" onClick={() => useCoach.getState().next()} className={step.done ? BUTTON : PRIMARY}>
              {step.done ? "Skip step" : "Next"}
            </button>
            <button type="button" onClick={() => note(key, { hint: true })} className={BUTTON}>
              Hint
            </button>
            <button type="button" onClick={() => (assistantOpen ? useUi.getState().closeAssistant() : useUi.getState().openAssistant())} className={BUTTON}>
              {assistantOpen ? "Hide chat" : "Show chat"}
            </button>
          </div>
        </CoachCard>
      )}

      {phase === "finished" && (
        <CoachCard corner="bottom-left" title="That's it" onClose={end} onEscape={end}>
          <p className="mt-1 text-[13px] leading-relaxed">
            {skipped > 0 ? "You can already do what was left. " : ""}Now try it on your own dashboard. Ask me “how do I…?” in the Assistant at any time.
          </p>
          <div className="mt-2 flex gap-2">
            <button type="button" autoFocus onClick={end} className={PRIMARY}>
              Back to my dashboard
            </button>
          </div>
        </CoachCard>
      )}
    </div>
  );
}
