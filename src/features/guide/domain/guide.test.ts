/** Lessons, keeping one's place, question matching and the signs of being stuck. */

import { describe, expect, it } from "vitest";
import { GUIDE_IDS, LESSON_IDS, TOPIC_IDS } from "../../../shared/help/guideIds";
import { questionsFor, suggestionsFor } from "../../ai/domain/suggestions";
import { HELP_TOPICS } from "../../help/domain/topics";
import { GOALS, LESSONS, lessonById, type Screen } from "./lessons";
import { ASK_WORDS, closest, matchGuide } from "./match";
import { after, before, readProgress, skipKnown, stepAt } from "./progress";
import { BROKEN_MS, offerFor, REGRET_MS, repeated } from "./stuck";

const screen: Screen = { view: "board", range: "6h", deviceId: null, panels: 4, positions: "a", sizes: "a", silentNoteOpen: false, expanded: false, preview: false, investigations: 0 };

describe("lessons", () => {
  it("are all there, with a hint on every step, and goals that name real ones", () => {
    expect(LESSONS.map((l) => l.id)).toEqual([...LESSON_IDS]);
    for (const step of LESSONS.flatMap((l) => l.steps)) expect(step.hint, step.id).toBeTruthy();
    for (const goal of GOALS) for (const id of goal.lessons) expect(lessonById(id), id).toBeDefined();
  });

  it("no step counts as done before the user has done anything", () => {
    for (const lesson of LESSONS) {
      for (const step of lesson.steps) {
        // "Close it" and "Back to fleet" are done by returning to the start state.
        if (["close", "back", "view-board"].includes(step.id)) continue;
        expect(step.done?.(screen, screen) ?? false, `${lesson.id}/${step.id}`).toBe(false);
      }
    }
  });
});

describe("keeping one's place", () => {
  const start = { queue: ["wrong" as const, "closer" as const], lesson: 0, step: 2 };

  it("moves into the next lesson, back again, and ends after the last", () => {
    expect(after(start)).toMatchObject({ lesson: 1, step: 0 });
    expect(before(after(start)!)).toMatchObject({ lesson: 0, step: 2 });
    expect(after({ ...start, lesson: 1, step: 2 })).toBeNull();
  });

  it("passes over what the user can already do", () => {
    const found = skipKnown({ ...start, step: 0 }, ["silent", "expand"]);
    expect(stepAt(found.at!)?.id).toBe("close");
    expect(found.skipped).toBe(2);
  });

  it.each(["", "nonsense", '{"skills":7,"resume":{"queue":["nope"]}}'])("trusts nothing stored as %j", (stored) => {
    expect(readProgress(stored)).toEqual({ skills: [], resume: null });
  });
});

describe("questions about using the app", () => {
  const cases: [string, string][] = [
    ["how do I resize a panel?", "panel-resize"], ["how can I move a chart", "panel-move"], ["how do i delete a panel", "panel-remove"],
    ["how do I add a panel?", "panel-add"], ["how do I edit a panel", "panel-edit"], ["how to duplicate a panel", "panel-edit"],
    ["how do I undo", "panel-remove"], ["how do I bring back a removed panel", "panel-back"], ["how do I reset the dashboard", "panel-reset"],
    ["how do I change the time range", "range"], ["can I pause the updates", "live"], ["how do I look at one device", "device"],
    ["how do I choose a region", "region"], ["how do I switch project", "project"], ["how do I open a dashboard", "dashboard"],
    ["what are the views for", "views"], ["what is orbit", "views"], ["what is topology", "topology"],
    ["how do I bookmark this", "address"], ["can I share this", "address"], ["where is the dark theme", "look"],
    ["what does amber mean", "limits"], ["what is critical?", "limits"], ["what are silent devices", "silent"],
    ["what does stale mean", "stale"], ["what are the circles on the chart", "unusual"], ["how do I zoom the map", "map"],
    ["what is a box plot", "chart-boxPlot"], ["how does the funnel work", "chart-funnel"], ["what is a heatmap", "chart-heatmap"],
    ["what is a treemap", "chart-treemap"], ["how do I read the radar", "chart-radar"], ["what is the uptime strip", "chart-uptimeStrip"],
    ["what does investigate do", "ask-investigate"], ["where are my conversations kept", "ask-history"], ["what can I ask", "start-ask"],
    ["what are commands", "commands"], ["walk me through it", "lesson-taster"], ["teach me the app", "lesson-taster"],
    ["show me around", "lesson-taster"], ["give me a tour", "lesson-taster"], ["what is the energy bridge", "chart-energyBridge"],
  ];
  it.each(cases)("“%s” is %s", (prompt, id) => expect(matchGuide(prompt)).toBe(id));

  it("leaves questions about the fleet, and panel requests, alone", () => {
    const fleet = ["zypp-del", "haul-trk", "platform"].flatMap((id) => [...questionsFor(id), ...suggestionsFor(id)]);
    const more = ["Where are my trucks", "why is the pack temperature high", "show me the speed", "last 7 days", "delete the speed panel", "what is wrong", "what is the average speed"];
    expect([...fleet, ...more].filter((p) => matchGuide(p) !== null)).toEqual([]);
  });

  it("admits it has no answer, and offers three near ones", () => {
    expect(matchGuide("how do I export to excel")).toBe("");
    expect(closest("how do I export to excel")).toHaveLength(3);
  });

  it("only ever names topics that exist", () => {
    expect([...TOPIC_IDS].sort()).toEqual(HELP_TOPICS.map((t) => t.id).sort());
    expect([...Object.keys(ASK_WORDS)].filter((id) => !GUIDE_IDS.includes(id))).toEqual([]);
  });
});

describe("signs of being stuck", () => {
  const quiet = { addedThenDeletedMs: null, brokenMs: 0, repeatedSearch: null };

  it.each([
    ["a panel added and soon deleted", { addedThenDeletedMs: REGRET_MS }, "add-delete"],
    ["a panel broken for a while", { brokenMs: BROKEN_MS }, "broken"],
    ["the same search twice", { repeatedSearch: "zoom" }, "search-again"],
  ])("offers help for %s", (_, signs, kind) => expect(offerFor({ ...quiet, ...signs })?.kind).toBe(kind));

  it("stays quiet short of each threshold", () => {
    expect(offerFor(quiet)).toBeNull();
    expect(offerFor({ addedThenDeletedMs: REGRET_MS + 1, brokenMs: BROKEN_MS - 1, repeatedSearch: null })).toBeNull();
  });

  it("notices a search made again, not one still being typed", () => {
    let state = repeated([], "zoom");
    expect(repeated(state.searches, "zoom").again).toBeNull();
    state = repeated(state.searches, "resize");
    expect(repeated(state.searches, "zoom").again).toBe("zoom");
  });
});
