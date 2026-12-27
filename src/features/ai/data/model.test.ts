/** With a model: what is sent, what its answer may do, and what happens when it
 *  fails. The model is a fake that returns whatever a test tells it to. */

import { beforeEach, describe, expect, it, vi } from "vitest";
import { makePanel, type PanelSpec } from "../../dashboards/domain/panelSpec";
import { DEVICES } from "../../../shared/catalog/fleet";
import type { DashboardContext } from "./assistantStore";
import type { Place } from "../domain/control";
import type { Reply } from "../domain/conversation";
import { modelRequestSchema, redactDevices } from "../domain/intent";

vi.mock("../../../shared/storage/workspace", async (importOriginal) => ({ ...(await importOriginal()),  get: vi.fn(async () => undefined), set: vi.fn(async () => {}) }));

const fetchMock = vi.fn();
let useAssistant: (typeof import("./assistantStore"))["useAssistant"];
let status: typeof import("./modelStatus");
let place: Place;
let panels: PanelSpec[];
const START: Place = { dashboardId: "default", view: "board", fleetId: "zypp-del", region: null, deviceId: null, range: "6h" };
const actions = { go: vi.fn((next: Place) => void (place = next)), remove: vi.fn(() => null), putBack: vi.fn(() => true), update: vi.fn() };
const ctx = (): DashboardContext => ({
  place,
  panels,
  dashboards: [
    { id: "default", name: "Fleet Overview", projectId: "zypp-del" },
    { id: "trucks", name: "Truck Operations", projectId: "haul-trk" },
  ],
  actions,
});

const modelSays = (intent: unknown, status = 200) => fetchMock.mockImplementation(async () => new Response(JSON.stringify(intent), { status }));
const posts = () => fetchMock.mock.calls.filter(([, init]) => (init as RequestInit | undefined)?.method === "POST").map(([, init]) => String((init as RequestInit).body));
const say = async (text: string): Promise<Reply> => {
  await useAssistant.getState().send(text, ctx());
  const last = useAssistant.getState().conversation.messages.at(-1);
  if (last?.role !== "assistant") throw new Error("no reply");
  return last.reply;
};
// Not something built-in matching can read, so it has to be the model's doing.
const VAGUE = "give me a sense of how warm things are getting";

beforeEach(async () => {
  vi.resetModules();
  await import("../../../test/catalog");
  ({ useAssistant } = await import("./assistantStore"));
  status = await import("./modelStatus");
  vi.clearAllMocks();
  fetchMock.mockReset();
  vi.stubGlobal("fetch", fetchMock);
  place = START;
  panels = [makePanel({ title: "Speed", viz: "timeseries", stream: "vehicle", field: "speed_kmph" }), makePanel({ title: "Pack voltage", viz: "stat", stream: "battery", field: "pack_voltage_v" })];
});

describe("what is sent", () => {
  it("recognises every device id in the catalog, in either case, and no reading, model or time", () => {
    for (const { id } of DEVICES) {
      expect(redactDevices(`is ${id} hot`)).toBe("is [a device] hot");
      expect(redactDevices(id.toLowerCase())).toBe("[a device]");
    }
    expect(redactDevices("speed of truck 42 and scooter #7")).toBe("speed of [a device] and [a device]");
    for (const kept of ["speed by model EV-2W-A1", "truck 24 hours", "over 60 °C for 7 days", "cell_temp_max_c", "Delhi–Mumbai", "BESS-500kWh"]) expect(redactDevices(kept)).toBe(kept);
  });

  it("takes ids out of a long hostile string without stalling", () => {
    const text = "aa-".repeat(200_000);
    const started = performance.now();
    modelRequestSchema.safeParse({ messages: [{ role: "user", text }], panel: null, panels: [text], scope: {} });
    expect(performance.now() - started).toBeLessThan(200);
  });

  // The promise in the privacy note, on the real request.
  it("sends no reading and no device id, whatever is typed, picked or saved", async () => {
    const [device, other] = DEVICES.filter((d) => d.fleetId === "zypp-del").map((d) => d.id) as [string, string];
    place = { ...START, deviceId: device, region: "Delhi NCR" };
    panels = [makePanel({ title: `Heat of ${other}`, viz: "timeseries", stream: "battery", field: "cell_temp_max_c" })];
    modelSays({ intent: "none" });
    await say(`is ${device} reporting?`);
    await say("which scooters have the hottest battery?");
    useAssistant.getState().investigate(panels[0]!.id, ctx());
    await say(`${VAGUE} on ${other.toLowerCase()}`);

    const body = JSON.parse(posts().at(-1)!) as Record<string, unknown>;
    const text = JSON.stringify(body);
    for (const { id } of DEVICES) expect(text.toLowerCase()).not.toContain(id.toLowerCase());
    expect(text).not.toContain("Delhi NCR");
    expect(body).toMatchObject({ panel: { title: "Heat of [a device]", field: "cell_temp_max_c" }, scope: { project: "Metro Delivery 2W", range: "6h", deviceSelected: true } });
    // Nothing beyond the contract: the parsed request is the request.
    expect(modelRequestSchema.parse(body)).toEqual(body);
    expect(Object.keys(body).sort()).toEqual(["messages", "panel", "panels", "scope"]);
    // Every word is a message, a title or a label. None is a figure with a unit.
    expect(text).not.toMatch(/\d(\.\d+)?\s?(°C|km\/h|%|V|kPa)/);
  });

  it("sends the last eight messages, ending with this one", async () => {
    modelSays({ intent: "none" });
    for (let i = 0; i < 7; i++) await say(`${VAGUE} ${"abcdefg"[i]}`);
    const { messages } = JSON.parse(posts().at(-1)!) as { messages: { role: string; text: string }[] };
    expect(messages).toHaveLength(8);
    expect(messages.at(-1)).toEqual({ role: "user", text: `${VAGUE} g` });
  });

  it("does not ask about what the words already settle", async () => {
    modelSays({ intent: "none" });
    await say("last 24 hours");
    await say("open truck operations");
    await say("undo");
    await say("delete the speed panel");
    await say("keep it");
    await say("how many devices are not reporting?");
    expect(posts()).toEqual([]);
  });
});

describe("what its answer may do", () => {
  it("previews a panel, checked against the catalog, and adds nothing", async () => {
    modelSays({ intent: "create", title: "Warmth", viz: "timeseries", stream: "battery", field: "cell_temp_max_c", aggregation: "max", groupBy: "model" });
    expect(await say(VAGUE)).toMatchObject({ type: "preview", source: "model", status: "open", spec: { title: "Warmth", query: { field: "cell_temp_max_c", groupBy: "model" } } });
    expect(actions.update).not.toHaveBeenCalled();
  });

  it("reports what the model's panel leaves out of the request", async () => {
    modelSays({ intent: "create", title: "Speed", stream: "vehicle", field: "speed_kmph" });
    expect(await say("average speed in Delhi")).toMatchObject({ type: "preview", source: "model", notes: [expect.stringContaining("“Delhi”")] });
  });

  it("answers a question with figures of the app's own", async () => {
    modelSays({ intent: "ask", ask: "over", stream: "battery", field: "cell_temp_max_c", value: 4242.4242 });
    const reply = await say(VAGUE);
    expect(reply).toMatchObject({ type: "answer", ask: "over", source: "model", spec: { query: { field: "cell_temp_max_c" } } });
    // The decimal point matters: the reply holds a timestamp and a random id, and
    // whole digits turn up in those by chance.
    expect(JSON.stringify(reply)).not.toContain("4242.4242");
  });

  it("takes no title that states a number the user did not", async () => {
    modelSays({ intent: "create", title: "Heat: 12 devices critical", stream: "battery", field: "cell_temp_max_c" });
    expect(await say(VAGUE)).toMatchObject({ spec: { title: "Max cell temperature" } });
    modelSays({ intent: "create", title: "Heat over 60", stream: "battery", field: "cell_temp_max_c" });
    expect(await say(`${VAGUE}, over 60`)).toMatchObject({ spec: { title: "Heat over 60" } });
  });

  it("changes a panel by name only as a preview", async () => {
    modelSays({ intent: "refine", panel: "speed", groupBy: "region", viz: "bar" });
    expect(await say(VAGUE)).toMatchObject({ type: "preview", targetId: panels[0]!.id, source: "model", spec: { viz: "bar", query: { groupBy: "region" } } });
    expect(actions.update).not.toHaveBeenCalled();
  });

  it("deletes nothing without the click", async () => {
    modelSays({ intent: "delete", panel: "Speed" });
    expect(await say(VAGUE)).toMatchObject({ type: "delete", status: "open", panel: { title: "Speed" } });
    expect(actions.remove).not.toHaveBeenCalled();
  });

  it("moves the dashboard, investigates, and asks when unsure", async () => {
    modelSays({ intent: "scope", project: "Metro Delivery 2W", region: "Delhi NCR", range: "24h" });
    expect(await say(VAGUE)).toMatchObject({ type: "moved", after: { range: "24h", region: "Delhi NCR" } });
    modelSays({ intent: "open_dashboard", name: "truck operations" });
    expect(await say(VAGUE)).toMatchObject({ type: "moved", after: { dashboardId: "trucks", fleetId: "haul-trk" } });
    modelSays({ intent: "switch_view", view: "ledger" });
    expect(await say(VAGUE)).toMatchObject({ type: "moved", after: { view: "ledger" } });
    modelSays({ intent: "investigate", panel: "Speed" });
    expect(await say(VAGUE)).toMatchObject({ type: "answer", ask: "summary", panelId: panels[0]!.id });
    place = START;
    modelSays({ intent: "clarify", question: "12 are at 99 °C. Which?", ask: "highest", options: [{ label: "99 °C", stream: "battery", field: "cell_temp_max_c" }, { stream: "motor", field: "motor_temp_c" }, { stream: "x", field: "y" }] });
    // In the app's words, not the model's, which could state a figure.
    expect(await say(VAGUE)).toMatchObject({ type: "question", question: "Which reading do you mean?", ask: "highest", options: [{ label: "Max cell temperature (battery)" }, { label: "Motor temperature (motor)" }] });
    expect(await say("Motor temperature")).toMatchObject({ type: "answer", ask: "highest", spec: { query: { field: "motor_temp_c" } } });
  });

  it.each([
    ["a reading that does not exist", { intent: "ask", ask: "level", stream: "battery", field: "mood" }],
    ["a project that does not exist", { intent: "scope", project: "Atlantis" }],
    ["a dashboard that does not exist", { intent: "open_dashboard", name: "Payroll" }],
    ["an intent of its own", { intent: "run", code: "alert(1)" }],
    ["no JSON object", "nonsense"],
  ])("falls back when it names %s, says so, and changes nothing", async (_name, intent) => {
    modelSays(intent);
    expect(await say("battery temperature")).toMatchObject({ type: "preview", source: "fallback", spec: { query: { field: "cell_temp_max_c" } } });
    expect(actions.go).not.toHaveBeenCalled();
  });
});

describe("without it", () => {
  it.each([429, 500, 502, 504])("reads the message itself after a %i, and says the model did not respond", async (status) => {
    modelSays({ error: "x" }, status);
    expect(await say("battery temperature")).toMatchObject({ type: "preview", source: "fallback" });
  });

  it("does the same when the network is down", async () => {
    fetchMock.mockRejectedValue(new TypeError("Failed to fetch"));
    expect(await say("battery temperature")).toMatchObject({ type: "preview", source: "fallback" });
  });

  it("asks once, then leaves it, when no model is set up", async () => {
    modelSays({ error: "not configured", code: "not_configured" }, 503);
    expect(await say("average speed")).toMatchObject({ type: "preview", source: "recorded" });
    await say("pack voltage");
    expect(posts()).toHaveLength(1);
    expect(status.useModelStatus.getState().on).toBe(false);
  });

  // Regression: one bad answer to the first check turned the model off, silently,
  // until the page was reloaded.
  it.each([["a 502", () => new Response("{}", { status: 502 })], ["no network", () => Promise.reject(new TypeError("Failed to fetch"))]])("still uses the model after the first check meets %s", async (_name, answer) => {
    // Reads are tried twice.
    fetchMock.mockImplementationOnce(async () => answer()).mockImplementationOnce(async () => answer());
    status.checkModel();
    // On, not unknown: messages will be sent, so the privacy note has to show.
    await vi.waitFor(() => expect(status.useModelStatus.getState().on).toBe(true), { timeout: 3_000 });
    modelSays({ intent: "ask", ask: "highest", stream: "battery", field: "cell_temp_max_c" });
    expect(await say(VAGUE)).toMatchObject({ type: "answer", source: "model" });
  });

  // Regression: any 503 turned the model off until reload, a brief outage included.
  it("keeps the model on through an outage", async () => {
    modelSays({ error: "unavailable", code: "unavailable" }, 503);
    await say("average speed");
    expect(status.useModelStatus.getState().on).toBe(true);
  });

  it.each([503, 404])("takes a %i as no model, and sends nothing", async (code) => {
    modelSays(code === 503 ? { code: "not_configured" } : {}, code);
    status.checkModel();
    await vi.waitFor(() => expect(status.useModelStatus.getState().on).toBe(false));
    await say("average speed");
    expect(posts()).toEqual([]);
  });

  it("finds out whether there is one without sending anything", async () => {
    modelSays({ configured: true });
    status.checkModel();
    status.checkModel();
    await vi.waitFor(() => expect(status.useModelStatus.getState().on).toBe(true));
    expect(fetchMock.mock.calls.map(([url, init]) => [url, init.method])).toEqual([["/api/assistant", "GET"]]);
  });
});
