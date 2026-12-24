import { describe, expect, it } from "vitest";
import { makePanel } from "../../dashboards/domain/panelSpec";
import { applyChange, describeChanges, followUpIdeas, readChange } from "./refine";

const FLEET = "zypp-del";
const base = () => makePanel({ title: "Battery temperature", viz: "timeseries", stream: "battery", field: "cell_temp_max_c", aggregation: "max", createdBy: "ai", prompt: "battery temperature" });

describe("readChange", () => {
  it.each([
    ["make it a bar chart", { viz: "bar" }],
    ["as a line", { viz: "timeseries" }],
    ["just the number right now", { viz: "stat" }],
    ["now split that by region", { groupBy: "region" }],
    ["by models", { groupBy: "model" }],
    ["remove the grouping", { groupBy: null }],
    ["use the average instead", { aggregation: "avg" }],
    ["for cohort b", { cohort: "B" }],
    ["all cohorts", { cohort: null }],
    ["last 24 hours", { range: "24h" }],
    ["call it Max heat by region", { title: "Max heat by region" }],
    ["rename it to “Pack heat”", { title: "Pack heat" }],
  ])("%s", (prompt, change) => {
    expect(readChange(prompt, FLEET)).toMatchObject({ change, rest: "" });
    expect(Object.keys(readChange(prompt, FLEET).change)).toEqual(Object.keys(change));
  });

  it("hands back the words it could not place", () => {
    expect(readChange("make it a red bar chart", FLEET)).toMatchObject({ change: { viz: "bar" }, rest: "red" });
    expect(readChange("same for motor temperature", FLEET).rest).toBe("motor temperature");
    expect(readChange("for cohort z", FLEET).unknownCohort).toBe("Z");
  });
});

describe("applyChange", () => {
  it("changes only what was named", () => {
    const next = applyChange(base(), { viz: "bar" }, "make it a bar chart", false);
    expect(next).toMatchObject({ viz: "bar", title: "Battery temperature", query: { field: "cell_temp_max_c", aggregation: "max", groupBy: null } });
    expect(next.meta.prompt).toBe("battery temperature → make it a bar chart");
  });

  it("keeps a saved panel's places, limits and authorship", () => {
    const saved = base();
    saved.meta = { ...saved.meta, createdBy: "user", prompt: null };
    saved.options = { ...saved.options, decimals: 3, thresholds: [{ value: 50, level: "warn" }] };
    saved.layouts = { ...saved.layouts, orbit: null };
    const next = applyChange(saved, { aggregation: "avg" }, "average", true);
    expect(next.layouts).toEqual(saved.layouts);
    expect(next.options).toMatchObject({ decimals: 3, thresholds: [{ value: 50, level: "warn" }] });
    expect(next.meta).toEqual(saved.meta);
  });

  it("drops limits and names set for another reading when the reading changes", () => {
    const saved = base();
    saved.options = { ...saved.options, unit: "°F", thresholds: [{ value: 50, level: "warn" }] };
    const next = applyChange(saved, { reading: { stream: "motor", field: "motor_temp_c" } }, "motor temperature instead", true);
    expect(next.title).toBe("Motor temperature");
    expect(next.options.thresholds).toEqual([]);
    expect(next.options.unit).toBeUndefined();
  });

  it("keeps the cohort in the title true", () => {
    const b = applyChange(base(), { cohort: "B" }, "cohort b", false);
    expect(b.title).toBe("Battery temperature · cohort B");
    expect(applyChange(b, { cohort: "C" }, "cohort c", false).title).toBe("Battery temperature · cohort C");
    expect(applyChange(b, { cohort: null }, "all cohorts", false).title).toBe("Battery temperature");
    expect(applyChange(b, { viz: "bar" }, "bar", false).title).toBe("Battery temperature · cohort B");
  });

  it("resizes an unsaved panel to suit its chart", () => {
    expect(applyChange(base(), { viz: "stat" }, "number", false).layouts.board).toMatchObject({ w: 3, h: 6 });
  });
});

describe("describeChanges", () => {
  it("lists every difference, and nothing for none", () => {
    const next = applyChange(base(), { viz: "bar", aggregation: "avg", groupBy: "region", cohort: "B" }, "x", false);
    expect(describeChanges(base(), next)).toEqual(["Line chart → Bar chart", "Maximum → Average", "Grouped by region", "Cohort B only", "Title: Battery temperature · cohort B"]);
    expect(describeChanges(base(), applyChange(base(), {}, "x", false))).toEqual([]);
  });
});

it("only suggests follow-ups that would change the panel", () => {
  const spec = applyChange(base(), { viz: "bar", groupBy: "model" }, "x", false);
  const ideas = followUpIdeas(spec, "6h", FLEET);
  expect(ideas).toContain("No grouping");
  expect(ideas).not.toContain("Bar chart");
  expect(ideas).not.toContain("Maximum");
});
