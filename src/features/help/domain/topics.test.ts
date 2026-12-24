/** Help's list is what keeps it true: every chart type and view is explained,
 *  every id is unique, and every phrase it tells people to type really works. */

import { describe, expect, it } from "vitest";
import { VIZ_IDS } from "../../../shared/charts/vizIds";
import { HELP_TARGETS } from "../../../shared/help/targets";
import { readControl, readDelete } from "../../ai/domain/control";
import { readChange } from "../../ai/domain/refine";
import { seedDashboards } from "../../dashboards/data/seed";
import { DASH_VIEWS } from "../../dashboards/domain/panelSpec";
import { DASH_VIEW_HINTS, DASH_VIEW_LABELS } from "../../dashboards/views/labels";
import { HELP_SECTIONS, HELP_TOPICS, searchShortcuts, searchTopics, topicForCommand } from "./topics";

const says = (id: string) => HELP_TOPICS.find((t) => t.id === id)!.says!;
const seeds = seedDashboards();
const dashboards = seeds.map((d) => ({ id: d.id, name: d.name, projectId: d.projectId ?? null }));

describe("help topics", () => {
  it("have unique ids, and every section has something in it", () => {
    expect(new Set(HELP_TOPICS.map((t) => t.id)).size).toBe(HELP_TOPICS.length);
    for (const s of HELP_SECTIONS.filter((x) => x.id !== "shortcuts")) expect(HELP_TOPICS.some((t) => t.section === s.id), s.id).toBe(true);
  });

  it("explain every chart type and every view", () => {
    for (const id of VIZ_IDS) expect(HELP_TOPICS.find((t) => t.id === `chart-${id}`)?.body, id).toBeTruthy();
    const views = HELP_TOPICS.find((t) => t.id === "views")!.body;
    for (const v of DASH_VIEWS) expect(views).toContain(`${DASH_VIEW_LABELS[v]}: ${DASH_VIEW_HINTS[v]}`);
  });

  it("point at every control that can be pointed at", () => {
    const used = new Set(HELP_TOPICS.map((t) => t.target));
    expect(HELP_TARGETS.filter((t) => !used.has(t))).toEqual([]);
  });

  it("do not mention the buttons that are switched off", () => {
    const text = HELP_TOPICS.map((t) => `${t.title} ${t.body}`).join(" ");
    expect(text).not.toMatch(/auto-?fit|\bShare\b/);
  });
});

describe("phrases Help tells people to type", () => {
  it.each(says("ask-move"))("“%s” moves the dashboard", (phrase) => {
    const place = { dashboardId: "default", view: "board", fleetId: "zypp-del", region: null, deviceId: null, range: "6h" } as const;
    expect(readControl(phrase, { place, dashboards, rangeIsForDashboard: true })).toMatchObject({ kind: "go" });
  });

  it.each(says("ask-delete"))("“%s” finds one panel", (phrase) => {
    const reading = readDelete(phrase, seeds[0]!.panels);
    expect(reading).toMatchObject({ kind: "named" });
    expect((reading as { matches: unknown[] }).matches).toHaveLength(1);
  });

  it.each(says("ask-refine"))("“%s” changes a preview", (phrase) => {
    expect(Object.keys(readChange(phrase, "zypp-del").change)).not.toEqual([]);
  });
});

describe("searching help", () => {
  it("finds a topic by its title, its text and other words for it", () => {
    const ids = (q: string) => searchTopics(q).map((t) => t.id);
    expect(ids("resize")).toContain("panel-resize");
    expect(ids("outlier")).toEqual(["unusual"]);
    expect(ids("bookmark")).toEqual(["address"]);
    expect(ids("  DRAG header ")).toContain("panel-move");
  });

  it("needs every word, and returns everything for an empty search", () => {
    expect(searchTopics("resize zebra")).toEqual([]);
    expect(searchTopics("  ")).toHaveLength(HELP_TOPICS.length);
  });

  it("covers the shortcuts too", () => {
    expect(searchShortcuts("resize").map((s) => s.keys)).toEqual([["Shift", "Arrow keys"]]);
  });
});

describe("topicForCommand", () => {
  it("prefers an exact command over the family its name looks like", () => {
    expect(topicForCommand("fleet-scope")?.id).toBe("device");
    expect(topicForCommand("fleet-zypp-del")?.id).toBe("project");
    expect(topicForCommand("no-such-command")).toBeUndefined();
  });
});
