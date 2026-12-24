import { describe, expect, it } from "vitest";
import { namesNoReading, placeAsked, readQuestion, withoutAsking } from "./question";
import { questionsFor, suggestionsFor } from "./suggestions";
import { FLEETS, devicesIn } from "../../../shared/catalog/fleet";

describe("readQuestion", () => {
  it.each([
    ["which devices are overheating?", "over"],
    ["how many scooters are over the motor temperature limit?", "over"],
    ["Which trucks are over the coolant temperature limit?", "over"],
    ["which scooter is fastest?", "highest"],
    ["which trucks have the lowest tyre pressure?", "lowest"],
    ["what is the average battery temperature?", "level"],
    ["what is the maximum speed?", "level"],
    ["why is the battery temperature rising?", "why"],
    ["when did the motor temperature go up?", "why"],
    ["and why?", "why"],
    ["how many devices are not reporting?", "silent"],
    ["how many trucks are there?", "silent"],
    ["is anything wrong with my fleet?", "health"],
    ["how is my fleet doing?", "health"],
    ["explain the speed panel", "summary"],
    ["investigate", "summary"],
  ])("%s → %s", (prompt, ask) => expect(readQuestion(prompt)?.ask).toBe(ask));

  it("compares groups when a group is asked for, even about silent devices", () => {
    expect(readQuestion("which model has the highest battery temperature?")).toEqual({ ask: "level", groupBy: "model" });
    expect(readQuestion("which corridor has the most devices offline?")).toEqual({ ask: "level", groupBy: "region" });
  });

  it.each(["battery temperature", "speed for the last 24 hours", "which devices are hottest as a table", "show me the average speed", "where are my trucks", "what about by region?", "is that a panel?", "make it a bar chart", "last 7 days"])(
    "leaves “%s” to the panels",
    (prompt) => expect(readQuestion(prompt)).toBeNull(),
  );

  it("offers questions that are questions, and panels that are not", () => {
    for (const { id } of FLEETS) {
      for (const q of questionsFor(id)) expect(readQuestion(q), q).not.toBeNull();
      for (const s of suggestionsFor(id)) expect(readQuestion(s), s).toBeNull();
    }
  });
});

describe("what a question is about", () => {
  it("keeps the reading and drops the asking", () => {
    expect(withoutAsking("which scooters have low battery?")).toContain("low battery");
    expect(withoutAsking("why is the motor temperature rising?")).toBe("is the motor temperature");
  });

  it.each(["why?", "which devices are highest?", "Which devices are over the limit?", "What changed?", "Which region is highest?", "which are over the limit?"])("“%s” names no reading of its own", (prompt) =>
    expect(namesNoReading(prompt, "zypp-del")).toBe(true),
  );
  it("knows when one is named", () => expect(namesNoReading("why is the speed dropping?", "zypp-del")).toBe(false));

  it("narrows to a region or device it names, and to nothing it does not", () => {
    const here = { fleetId: "haul-trk", region: null, deviceId: null };
    const device = devicesIn("zypp-del")[0]!;
    expect(placeAsked(`is ${device.id.toLowerCase()} reporting?`, here)).toEqual({ fleetId: "zypp-del", region: null, deviceId: device.id });
    const region = devicesIn("zypp-del")[0]!.region;
    expect(placeAsked("maximum speed in Delhi", { ...here, fleetId: "zypp-del" }).region).toBe(region);
    expect(placeAsked("maximum speed", here)).toEqual(here);
  });
});
