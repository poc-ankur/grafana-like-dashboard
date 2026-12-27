/** The guide as the app joins it up: practice and putting back, questions,
 *  "What is this?", progress, and the offer to someone who seems stuck. */

import { act, fireEvent, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const saved = vi.fn(() => Promise.resolve());
vi.mock("../shared/storage/workspace", async (importOriginal) => ({ ...(await importOriginal()),  get: vi.fn(() => Promise.resolve(undefined)), set: saved }));

const { useCoach, PROGRESS_KEY } = await import("../features/guide/data/coachStore");
const { useDashboard, PRACTICE_ID } = await import("../features/dashboards/data/dashboardsStore");
const { useAssistant } = await import("../features/ai/data/assistantStore");
const { useScope } = await import("../shared/scope/scopeStore");
const { appHelp } = await import("../shared/help/appHelp");
const { useGuide } = await import("./guideStore");
const { GuideHost, DONE_MS, WATCH_MS } = await import("./GuideHost");
const { GuideAssist, BROKEN_CHECK_MS } = await import("./GuideAssist");
const { BROKEN_MS, STUCK_MS } = await import("../features/guide/domain/stuck");

const show = () =>
  render(
    <MemoryRouter initialEntries={["/dashboards"]}>
      <div data-help="range">
        <button type="button" onClick={() => useScope.getState().setRange("24h")}>
          24h
        </button>
      </div>
      <GuideHost overlay={false} />
      <GuideAssist overlay={false} />
    </MemoryRouter>,
  );

const card = () => screen.queryByRole("region", { name: "Guide" });
const wait = (ms: number) => act(() => vi.advanceTimersByTimeAsync(ms));

beforeEach(() => {
  localStorage.clear();
  window.matchMedia = ((media: string) => ({ matches: false, media, addEventListener: () => {}, removeEventListener: () => {} })) as unknown as typeof window.matchMedia;
  useCoach.setState({ phase: "off", at: null, progress: { skills: [], resume: null }, offersOff: false, skipped: 0 });
  useGuide.setState({ welcome: false, tip: null, tipsOff: false });
  useScope.getState().setRange("6h");
  saved.mockClear();
});
afterEach(() => vi.useRealTimers());

describe("a walkthrough", () => {
  it("works on a copy, and puts everything back when it ends", async () => {
    const user = userEvent.setup();
    const before = useDashboard.getState().dashboard;
    const conversation = useAssistant.getState().conversation;
    show();

    act(() => useCoach.getState().open());
    await user.click(screen.getByRole("button", { name: "Just looking" }));
    expect(useDashboard.getState().activeId).toBe(PRACTICE_ID);
    expect(screen.getByText("Practice copy: your dashboard is not changed")).toBeVisible();

    act(() => {
      useScope.getState().setRange("7d");
      useDashboard.getState().removePanel(useDashboard.getState().dashboard.panels[0]!.id);
    });
    await user.click(screen.getByRole("button", { name: "End walkthrough" }));

    expect(useDashboard.getState().dashboard).toEqual(before);
    expect(useAssistant.getState().conversation).toBe(conversation);
    expect(useScope.getState().range).toBe("6h");
    expect(card()).not.toBeInTheDocument();
    expect(saved).not.toHaveBeenCalled();
  });

  it("moves on only when the app shows the step was done", async () => {
    vi.useFakeTimers();
    show();
    act(() => useCoach.getState().begin(["closer"]));
    await wait(WATCH_MS * 4);
    expect(card()).toHaveTextContent("Look closer · 1 of 3");

    fireEvent.click(screen.getByRole("button", { name: "24h" }));
    await wait(WATCH_MS);
    expect(card()).toHaveTextContent("Done.");
    await wait(DONE_MS);
    expect(card()).toHaveTextContent("Look closer · 2 of 3");
    expect(useCoach.getState().progress.skills).toContain("range");
  });

  it("asks before Escape ends it, and offers to carry on from the same place", async () => {
    const user = userEvent.setup();
    show();
    act(() => useCoach.getState().begin(["wrong"]));
    await user.click(screen.getByRole("button", { name: "Skip step" }));
    screen.getByRole("button", { name: "Hint" }).focus();
    await user.keyboard("{Escape}");
    await user.click(screen.getByRole("button", { name: "End" }));
    expect(JSON.parse(localStorage.getItem(PROGRESS_KEY)!).resume).toMatchObject({ step: 1 });

    act(() => useCoach.getState().open());
    await user.click(screen.getByRole("button", { name: "Carry on where we stopped" }));
    expect(card()).toHaveTextContent("2 of 3");
  });

  it.each([
    ["half a minute without progress", () => wait(STUCK_MS)],
    ["three presses somewhere else", async () => [1, 2, 3].forEach(() => fireEvent.click(document.body))],
  ])("shows the hint after %s", async (_, struggle) => {
    vi.useFakeTimers();
    show();
    act(() => useCoach.getState().begin(["closer"]));
    await wait(WATCH_MS * 2);
    expect(card()).not.toHaveTextContent("The buttons from 15m to 7d.");
    await act(async () => void (await struggle()));
    expect(card()).toHaveTextContent("The buttons from 15m to 7d.");
  });

  it("stops if the practice copy is left from underneath", () => {
    show();
    act(() => useCoach.getState().begin(["closer"]));
    act(() => useDashboard.getState().selectDashboard(useDashboard.getState().dashboards[1]!.id));
    expect(useCoach.getState().phase).toBe("off");
  });
});

describe("outside a walkthrough", () => {
  it("answers how to use the app in the assistant, and leaves fleet questions alone", async () => {
    show();
    expect(appHelp()!.answer("how do I resize a panel?")).toMatchObject({ topicId: "panel-resize", lessonId: "yours" });
    expect(appHelp()!.answer("How many devices are not reporting?")).toBeNull();
    expect(appHelp()!.answer("how do I export to excel")).toMatchObject({ topicId: null, title: "I don't have that one" });
    expect(appHelp()!.byId("made-up")).toBeNull();
    expect(appHelp()!.byId("lesson-nope")).toBeNull();
  });

  it("explains what is pointed at without working it", async () => {
    const user = userEvent.setup();
    show();
    act(() => appHelp()!.pick());
    await user.click(screen.getByRole("button", { name: "24h" }));
    expect(card()).toHaveTextContent(/time range/i);
    expect(useScope.getState().range).toBe("6h");
  });

  it("remembers what the user does alone", async () => {
    const user = userEvent.setup();
    show();
    await user.click(screen.getByRole("button", { name: "24h" }));
    expect(useCoach.getState().progress.skills).toContain("range");
  });

  it.each([
    ["offers once when a panel stays broken", false, true],
    ["says nothing once told not to", true, false],
  ])("%s", async (_, offersOff, offered) => {
    vi.useFakeTimers();
    useCoach.setState({ offersOff });
    render(
      <MemoryRouter>
        <div data-panel-state="error" />
        <GuideAssist overlay={false} />
      </MemoryRouter>,
    );
    await wait(BROKEN_MS + BROKEN_CHECK_MS);
    expect(card() !== null).toBe(offered);
    if (!offered) return;
    fireEvent.click(screen.getByRole("button", { name: "Not now" }));
    await wait(BROKEN_MS * 2);
    expect(card()).not.toBeInTheDocument();
  });

  it("offers a lesson when a panel is added and taken straight off", () => {
    show();
    act(() => useDashboard.getState().duplicatePanel(useDashboard.getState().dashboard.panels[0]!.id));
    const added = useDashboard.getState().dashboard.panels.at(-1)!;
    act(() => useDashboard.getState().removePanel(added.id));
    expect(card()).toHaveTextContent("Not the panel you wanted?");
  });
});
