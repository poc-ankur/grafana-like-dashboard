import { describe, expect, it } from "vitest";
import { makePanel } from "../../dashboards/domain/panelSpec";
import { movePlace, readControl, readDelete, type Place } from "./control";

const place: Place = { dashboardId: "default", view: "board", fleetId: "zypp-del", region: null, deviceId: null, range: "6h" };
const dashboards = [
  { id: "default", name: "Fleet Overview", projectId: "zypp-del" },
  { id: "battery-health", name: "Battery Health", projectId: "zypp-del" },
  { id: "truck-operations", name: "Truck Operations", projectId: "haul-trk" },
  { id: "national-freight", name: "National Freight", projectId: "freight" },
];
const read = (prompt: string, over: Partial<Place> = {}) => readControl(prompt, { place: { ...place, ...over }, dashboards, rangeIsForDashboard: true });

describe("readControl", () => {
  it.each([
    ["last 7 days", { range: "7d" }],
    ["show the last 24 hours", { range: "24h" }],
    ["set the time range to 1 hour", { range: "1h" }],
    ["zoom out to 7 days", { range: "7d" }],
    ["show everything for the last hour", { range: "1h" }],
    ["switch to ledger", { view: "ledger" }],
    ["orbit view", { view: "orbit" }],
    ["show me the topology", { view: "topology" }],
    ["open battery health", { dashboardId: "battery-health" }],
    ["show the battery health dashboard", { dashboardId: "battery-health" }],
    ["go to fleet overview", { dashboardId: "default" }],
    ["open the truck dashboard", { dashboardId: "truck-operations" }],
    ["switch to the Pune pilot", { fleetId: "pilot-pnq" }],
    ["change the project to long-haul trucks", { fleetId: "haul-trk" }],
    ["city commuter 2w", { fleetId: "lectrix-blr" }],
    ["open ZYPP-DEL-0042", { deviceId: "ZYPP-DEL-0042" }],
    ["device 42", { deviceId: "ZYPP-DEL-0042" }],
    ["show pilot-pnq-0003", { fleetId: "pilot-pnq", deviceId: "PILOT-PNQ-0003" }],
    ["all devices", { deviceId: null }],
    ["back to the fleet", { deviceId: null }],
    ["clear the filters", { region: null, deviceId: null }],
    ["show ZYPP-DEL-0042 for the last 24 hours", { deviceId: "ZYPP-DEL-0042", range: "24h" }],
    ["switch to Pune pilot and show the last 24 hours", { fleetId: "pilot-pnq", range: "24h" }],
  ])("%s", (prompt, patch) => {
    expect(read(prompt)).toEqual({ kind: "go", patch, notes: [] });
  });

  it.each([
    "speed for the last 24 hours",
    "battery health",
    "show battery health",
    "show failures by project",
    "speed",
    "switch to a bar chart",
    "change to the average",
    "switch to table view",
    "last 24 hours by region",
    "last 24 hours and speed",
    "speed for ZYPP-DEL-0042",
    "battery temperature and motor temperature",
    "make the speed panel a table",
    "devices offline",
    "devices offline in the last hour",
    "only cohort B",
    "where are my trucks",
  ])("%s is about a panel", (prompt) => {
    expect(read(prompt)).toBeNull();
  });

  it("picks a region this project has", () => {
    expect(read("only Delhi–Jaipur", { fleetId: "haul-trk" })).toMatchObject({ patch: { region: "Delhi–Jaipur" } });
    expect(read("filter to mumbai", { fleetId: "haul-trk" })).toMatchObject({ patch: { region: "Mumbai–Pune" } });
  });

  it("asks when a name fits several places", () => {
    const out = read("switch to trucks");
    expect(out?.kind === "choose" && out.options.map((o) => o.label)).toEqual(["Truck Operations · dashboard", "Long-haul Trucks · project", "National Freight Trucks · project"]);
  });

  it("does what it can of a longer request and names the rest", () => {
    expect(read("open truck operations and show coolant temperature")).toMatchObject({ patch: { dashboardId: "truck-operations" }, notes: [expect.stringContaining("show coolant temperature")] });
  });

  it.each([
    ["set the time range to 30 days", /can be last 15m/],
    ["open the finance dashboard", /no dashboard called “finance”.*Fleet Overview/],
    ["open ZYPP-DEL-9999", /no device called ZYPP-DEL-9999/],
    ["device 5000", /no device 5000/],
  ])("%s says why not", (prompt, words) => {
    const out = read(prompt);
    expect(out?.kind === "say" && out.text).toMatch(words);
  });
});

it("drops the device and region when the project changes, as the project control does", () => {
  const from = { ...place, region: "Delhi NCR", deviceId: "ZYPP-DEL-0042" };
  expect(movePlace(from, { fleetId: "haul-trk" }, dashboards)).toMatchObject({ region: null, deviceId: null });
  expect(movePlace(from, { range: "7d" }, dashboards)).toMatchObject({ region: "Delhi NCR", deviceId: "ZYPP-DEL-0042" });
});

describe("readDelete", () => {
  const panels = ["Speed", "Average speed", "Cohort B · failed"].map((title) => makePanel({ title, viz: "stat", stream: "vehicle", field: "speed_kmph" }));
  const titles = (prompt: string) => {
    const out = readDelete(prompt, panels);
    return out?.kind === "named" ? out.matches.map((p) => p.title) : out?.kind ?? null;
  };
  it.each([
    ["delete the speed panel", ["Speed"]],
    ["please remove “Average speed” from the dashboard", ["Average speed"]],
    ["delete cohort b failed", ["Cohort B · failed"]],
    ["delete spee", ["Speed", "Average speed"]],
    ["delete humidity", []],
    ["delete it", "this"],
    ["remove this panel from my dashboard", "this"],
    ["delete all panels", "say"],
    ["delete the dashboard", "say"],
    ["remove the grouping", null],
    ["speed", null],
  ])("%s", (prompt, expected) => {
    expect(titles(prompt)).toEqual(expected);
  });
});
