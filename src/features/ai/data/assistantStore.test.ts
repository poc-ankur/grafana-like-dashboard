/** Whole conversations, through the real interpreter and store. The dashboard
 *  is a plain list of panels, as the page hands it over. */

import { beforeEach, describe, expect, it, vi } from "vitest";
import { makePanel, type PanelSpec } from "../../dashboards/domain/panelSpec";
import type { Place } from "../domain/control";
import type { PreviewReply, Reply } from "../domain/conversation";
import type { DashboardContext } from "./assistantStore";
import { suggestionsFor } from "../domain/suggestions";
import { FLEETS } from "../../../shared/catalog/fleet";
import { parsePrompt } from "./providers";

const idb = vi.hoisted(() => ({ data: new Map<string, unknown>() }));
vi.mock("../../../shared/storage/workspace", async (importOriginal) => ({ ...(await importOriginal()), 
  get: vi.fn(async (key: string) => structuredClone(idb.data.get(key))),
  set: vi.fn(async (key: string, value: unknown) => void idb.data.set(key, structuredClone(value))),
}));

type Store = typeof import("./assistantStore");
let useAssistant: Store["useAssistant"];
const fetchMock = vi.fn();

/** A fresh copy of the module is a fresh page load over the same storage. */
async function reload() {
  vi.resetModules();
  await import("../../../test/catalog");
  ({ useAssistant } = await import("./assistantStore"));
}

beforeEach(async () => {
  idb.data.clear();
  place = START;
  board = [];
  fetchMock.mockReset().mockImplementation(async () => new Response('{"code":"not_configured"}', { status: 503 }));
  vi.stubGlobal("fetch", fetchMock);
  await reload();
});

/** The dashboard in miniature: messages act on it through the same functions. */
const START: Place = { dashboardId: "default", view: "board", fleetId: "zypp-del", region: null, deviceId: null, range: "6h" };
const DASHBOARDS = [
  { id: "default", name: "Fleet Overview", projectId: "zypp-del" },
  { id: "battery-health", name: "Battery Health", projectId: "bess-grid" },
  { id: "truck-operations", name: "Truck Operations", projectId: "haul-trk" },
];
let place = START;
let board: PanelSpec[] = [];
const ctx = (panels: PanelSpec[] = board): DashboardContext => ({
  place,
  dashboards: DASHBOARDS,
  panels: (board = panels),
  actions: {
    go: (next) => void (place = next),
    remove: (id) => {
      const spec = board.find((p) => p.id === id);
      board = board.filter((p) => p.id !== id);
      return spec ? { spec, index: 0, layouts: {} } : null;
    },
    putBack: ({ spec }) => (board = [spec, ...board]).length > 0,
    update: (id, spec) => void (board = board.map((p) => (p.id === id ? { ...spec, id } : p))),
  },
});
const messages = () => useAssistant.getState().conversation.messages;
function lastReply(): Reply {
  const last = messages().at(-1);
  if (last?.role !== "assistant") throw new Error("no reply");
  return last.reply;
}
function lastPreview(): PreviewReply {
  const reply = lastReply();
  if (reply.type !== "preview") throw new Error(`expected a preview, got ${JSON.stringify(reply)}`);
  return reply;
}
const say = async (text: string, panels?: PanelSpec[]) => {
  await useAssistant.getState().send(text, ctx(panels));
  return lastReply();
};
const speedPanel = () => makePanel({ title: "Speed", viz: "timeseries", stream: "vehicle", field: "speed_kmph" });

describe("building a panel by talking", () => {
  it("refines one panel over several messages", async () => {
    await say("battery temperature");
    await say("make it a bar chart");
    await say("now split that by region");
    await say("last 24 hours");
    expect(lastPreview()).toMatchObject({
      targetId: null,
      range: "24h",
      changes: ["Time range: last 24h"],
      spec: { viz: "bar", query: { field: "cell_temp_max_c", aggregation: "max", groupBy: "region" } },
    });
    expect(messages()).toHaveLength(8);
  });

  it("starts a new panel when another reading is asked for, and swaps the reading when told to", async () => {
    await say("battery temperature by model");
    await say("motor temperature instead");
    expect(lastPreview().spec.query).toMatchObject({ field: "motor_temp_c", groupBy: "model" });
    await say("speed");
    expect(lastPreview().spec.query).toMatchObject({ field: "speed_kmph", groupBy: null });
  });

  it("applies what it can and reports the rest", async () => {
    await say("speed");
    await say("make it a red bar chart");
    expect(lastPreview().spec.viz).toBe("bar");
    expect(lastPreview().notes.join()).toMatch(/Not applied: “red”/);
  });

  it("says so when nothing would change, instead of showing the same preview again", async () => {
    await say("speed");
    expect(await say("make it a line chart")).toEqual({ type: "text", text: "The panel is already like that." });
    expect((await say("make it bigger")).type).toBe("text");
  });

  it("does not claim to average a count of devices", async () => {
    await say("devices offline");
    const reply = await say("show the average instead");
    expect(reply.type === "text" && reply.text).toMatch(/always a total/);
  });

  it("does not save on “add it”: that takes the button", async () => {
    await say("speed");
    const reply = await say("add it to the dashboard");
    expect(reply.type === "text" && reply.text).toMatch(/button on the preview/);
  });
});

describe("changing a panel on the dashboard", () => {
  it("finds it by name and lists every change since the saved version", async () => {
    const speed = speedPanel();
    await say("make the speed panel a table", [speed]);
    await say("maximum", [speed]);
    expect(lastPreview()).toMatchObject({ targetId: speed.id, changes: ["Line chart → Table", "Average → Maximum"] });
  });

  it("asks which panel when it cannot tell, and accepts a typed answer", async () => {
    const panels = [speedPanel(), makePanel({ title: "Charge", viz: "timeseries", stream: "battery", field: "soc_pct" })];
    expect((await say("make it a bar chart", panels)).type).toBe("which");
    await say("charge", panels);
    expect(lastPreview()).toMatchObject({ targetId: panels[1]!.id, spec: { viz: "bar", query: { field: "soc_pct" } } });
  });

  it("asks which one when two share a name", async () => {
    const panels = [speedPanel(), makePanel({ title: "Speed by model", viz: "bar", stream: "vehicle", field: "speed_kmph" }), makePanel({ title: "Top speed", viz: "stat", stream: "vehicle", field: "speed_kmph" })];
    const reply = await say("turn the top panel into a table", panels);
    expect(reply.type).toBe("preview");
    const two = await say("turn the spee panel into a table", panels);
    if (two.type !== "which") throw new Error("expected a question");
    await useAssistant.getState().choosePanel(messages().at(-1)!.id, panels[1]!.id, ctx(panels));
    expect(lastPreview()).toMatchObject({ targetId: panels[1]!.id, spec: { viz: "table" } });
  });

  it("says when there is no such panel", async () => {
    const speed = speedPanel();
    const missing = await say("make the humidity panel a table", [speed]);
    expect(missing.type === "text" && missing.text).toMatch(/no panel called “humidity”/);
  });
});

describe("moving the dashboard", () => {
  const did = (reply: Reply) => (reply.type === "moved" ? reply.changes : JSON.stringify(reply));

  it("does it at once, says everything that changed, and undoes exactly that", async () => {
    place = { ...START, region: "Delhi NCR" };
    expect(did(await say("open truck operations"))).toEqual(["Dashboard: Truck Operations", "Fleet: Long-haul Trucks", "All regions"]);
    expect(place).toMatchObject({ dashboardId: "truck-operations", fleetId: "haul-trk", region: null });
    await say("undo");
    expect(place).toEqual({ ...START, region: "Delhi NCR" });
    expect((await say("undo")).type).toBe("text");
    expect(place).toEqual({ ...START, region: "Delhi NCR" });
  });

  it("undoes the latest first, then the one before", async () => {
    await say("last 7 days");
    await say("ledger view");
    await say("undo that");
    expect(place).toEqual({ ...START, range: "7d" });
    await say("undo");
    expect(place).toEqual(START);
  });

  it("keeps what the user has changed since, and refuses to undo over it", async () => {
    await say("last 7 days");
    place = { ...place, view: "orbit" };
    await say("undo");
    expect(place, "the view was theirs").toEqual({ ...START, view: "orbit" });

    await say("last 7 days");
    place = { ...place, range: "1h" };
    const reply = await say("undo");
    expect(reply.type === "text" && reply.text).toMatch(/changed since/);
    expect(place.range).toBe("1h");
  });

  it("sends nothing to the model", async () => {
    await say("show ZYPP-DEL-0042");
    expect(place.deviceId).toBe("ZYPP-DEL-0042");
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("leaves a preview's own time range to the preview", async () => {
    await say("speed");
    await say("last 24 hours");
    expect(lastPreview().range).toBe("24h");
    expect(place.range).toBe("6h");
    await say("set the dashboard to 7 days");
    expect(place.range).toBe("7d");
  });

  it("asks which when a name fits several, and takes a typed answer", async () => {
    expect((await say("switch to trucks")).type).toBe("where");
    expect(place).toEqual(START);
    await say("national freight trucks");
    expect(place.fleetId).not.toBe("zypp-del");
  });

  it("does nothing when it is already there", async () => {
    const reply = await say("last 6 hours");
    expect(reply.type === "text" && reply.text).toMatch(/already showing/);
  });
});

describe("deleting a panel", () => {
  const deletion = () => {
    const reply = lastReply();
    if (reply.type !== "delete") throw new Error(`expected a confirmation, got ${JSON.stringify(reply)}`);
    return { reply, id: messages().at(-1)!.id };
  };

  it("deletes nothing by message alone, not even “yes”", async () => {
    await say("delete the speed panel", [speedPanel()]);
    deletion();
    const reply = await say("yes");
    expect(reply.type === "text" && reply.text).toMatch(/button to confirm/);
    expect(board).toHaveLength(1);
  });

  it("deletes on the click, and undo puts it back", async () => {
    const speed = speedPanel();
    await say("delete speed", [speed]);
    useAssistant.getState().deletePanel(deletion().id, ctx());
    expect(board).toEqual([]);
    await say("undo");
    expect(board).toEqual([speed]);
    await say("make it a table");
    expect(lastPreview().targetId).toBe(speed.id);
  });

  it("can still be undone after a reload", async () => {
    const speed = speedPanel();
    await say("delete speed", [speed]);
    useAssistant.getState().deletePanel(deletion().id, ctx());
    await reload();
    await say("undo");
    expect(board).toEqual([speed]);
  });

  it("only goes back on the dashboard it came from", async () => {
    await say("delete speed", [speedPanel()]);
    useAssistant.getState().deletePanel(deletion().id, ctx());
    place = { ...place, dashboardId: "truck-operations" };
    const reply = await say("undo");
    expect(reply.type === "text" && reply.text).toMatch(/Open Fleet Overview first/);
    expect(board).toEqual([]);
  });

  it("takes “it” from the conversation, asks when a name fits several, and “no” keeps it", async () => {
    const panels = [speedPanel(), makePanel({ title: "Speed by model", viz: "bar", stream: "vehicle", field: "speed_kmph" }), makePanel({ title: "Top speed", viz: "stat", stream: "vehicle", field: "speed_kmph" })];
    expect((await say("remove the spee panel", panels)).type).toBe("which");
    await say("top speed");
    expect(deletion().reply.panel.id).toBe(panels[2]!.id);
    expect(await say("no")).toEqual({ type: "text", text: "Nothing was deleted." });
    expect(board).toHaveLength(3);
    expect(messages().some((m) => m.role === "assistant" && m.reply.type === "delete" && m.reply.status === "kept")).toBe(true);
    await say("delete it");
    expect(deletion().reply.panel.id).toBe(panels[2]!.id);
  });
});

describe("undoing a save", () => {
  it("puts an updated panel back, unless it has been edited since", async () => {
    const speed = speedPanel();
    const save = async () => {
      await say("make the speed panel a table", [speed]);
      const id = messages().at(-1)!.id;
      const { spec } = lastPreview();
      ctx().actions.update(speed.id, spec);
      useAssistant.getState().settle(id, { status: "updated", savedId: speed.id, rangeBefore: null, specBefore: speed });
    };
    await save();
    await say("undo");
    expect(board[0]?.viz).toBe("timeseries");

    await save();
    board = board.map((p) => ({ ...p, title: "Mine now" }));
    await say("undo");
    expect(board[0]).toMatchObject({ title: "Mine now", viz: "table" });
  });
});

describe("questions", () => {
  it("takes a typed answer and keeps the rest of the request", async () => {
    expect((await say("max temperature by model as a table")).type).toBe("question");
    await say("motor temperature");
    expect(lastPreview().spec).toMatchObject({ viz: "table", query: { field: "motor_temp_c", aggregation: "max", groupBy: "model" } });
  });

  it("can only be answered once", async () => {
    const asked = await say("show temperature");
    if (asked.type !== "question") throw new Error("expected a question");
    const id = messages().at(-1)!.id;
    useAssistant.getState().chooseReading(id, asked.options[0]!, ctx());
    const count = messages().length;
    useAssistant.getState().chooseReading(id, asked.options[1]!, ctx());
    expect(messages()).toHaveLength(count);
  });
});

describe("requests in flight", () => {
  it("drops the answer to a request that was stopped", async () => {
    let answer!: (r: Response) => void;
    fetchMock.mockImplementation(() => new Promise<Response>((resolve) => (answer = resolve)));
    const sent = useAssistant.getState().send("speed", ctx());
    await vi.waitFor(() => expect(fetchMock).toHaveBeenCalled());
    expect(useAssistant.getState().busy).toBe(true);

    useAssistant.getState().stop();
    answer(new Response(JSON.stringify({ stream: "vehicle", field: "speed_kmph" })));
    await sent;
    expect(useAssistant.getState().busy).toBe(false);
    expect(messages()).toHaveLength(2);
    expect(lastReply()).toEqual({ type: "text", text: "Stopped. Nothing was changed." });
  });
});

describe("between visits", () => {
  it("reopens the conversation and can go on from it", async () => {
    await say("speed");
    await reload();
    await useAssistant.getState().hydrate();
    expect(messages()).toHaveLength(2);
    await say("by region");
    expect(lastPreview().spec.query).toMatchObject({ field: "speed_kmph", groupBy: "region" });
  });

  it("keeps the old conversation when a new one starts", async () => {
    await say("speed");
    useAssistant.getState().newConversation();
    expect(messages()).toEqual([]);
    await say("motor temperature");
    await reload();
    await useAssistant.getState().hydrate();
    expect(useAssistant.getState().conversation.title).toBe("motor temperature");
    expect(useAssistant.getState().others.map((c) => c.title)).toEqual(["speed"]);
  });

  // Regression: a failed request looked exactly like having no conversations.
  it("says when the saved ones could not be loaded, and loads them on a second try", async () => {
    await say("speed");
    await reload();
    const { get } = await import("../../../shared/storage/workspace");
    const { useErrorToast } = await import("../../../shared/ui/errorToast");
    vi.mocked(get).mockRejectedValueOnce(new Error("offline"));
    await useAssistant.getState().hydrate();
    expect(messages()).toEqual([]);
    const shown = useErrorToast.getState().shown;
    expect(shown?.message).toContain("could not be loaded");
    shown!.action!.run();
    await useAssistant.getState().hydrate();
    expect(messages()).toHaveLength(2);
  });

  it("starts fresh over data it cannot read", async () => {
    idb.data.set("byteprism.assistant", { version: 99, conversations: "?" });
    await reload();
    await useAssistant.getState().hydrate();
    expect(messages()).toEqual([]);
  });
});

it.each(FLEETS.map((f) => [f.name, f.id]))("every suggestion for %s makes a panel that project can fill", async (_name, fleetId) => {
  for (const suggestion of suggestionsFor(fleetId)) {
    const out = await parsePrompt(suggestion, { fleetId, range: "6h" });
    expect(out.kind, suggestion).toBe("panel");
    if (out.kind === "panel") expect(out.repairs, suggestion).toEqual([]);
  }
});

describe("questions about the data", () => {
  const answer = () => {
    const reply = lastReply();
    if (reply.type !== "answer") throw new Error(`expected an answer, got ${JSON.stringify(reply)}`);
    return reply;
  };
  const speed = () => makePanel({ title: "Speed", viz: "timeseries", stream: "vehicle", field: "speed_kmph" });

  it("answers in the chat, changes nothing, and stores no figure", async () => {
    await say("what is the average speed?");
    expect(answer()).toMatchObject({ ask: "level", spec: { query: { stream: "vehicle", field: "speed_kmph", aggregation: "avg" } }, place: { fleetId: "zypp-del", range: "6h" } });
    expect(place).toEqual(START);
    expect(Object.keys(answer()).sort()).toEqual(["asOf", "ask", "notes", "panelId", "place", "source", "spec", "type"]);
  });

  it("asks which reading when several fit, then answers the question that was asked", async () => {
    await say("which devices are overheating?");
    const asked = lastReply();
    if (asked.type !== "question") throw new Error("expected a question");
    await say(asked.options[1]!.label);
    expect(answer()).toMatchObject({ ask: "over", spec: { query: { field: asked.options[1]!.field } } });
  });

  it("goes on from the last answer: why, another window, and as a panel", async () => {
    await say("which scooters have the hottest battery?");
    await say("why?");
    expect(answer()).toMatchObject({ ask: "why", spec: { query: { field: "cell_temp_max_c" } } });
    await say("last 24 hours");
    expect(answer()).toMatchObject({ ask: "why", place: { range: "24h" } });
    expect(place.range).toBe("6h");
    await say("show it as a panel");
    expect(lastPreview()).toMatchObject({ targetId: null, range: "24h", spec: { viz: "timeseries" } });
  });

  it("looks where the question says, and says when it cannot", async () => {
    await say("what is the maximum speed in Delhi?");
    expect(answer().place.region).toMatch(/Delhi/);
    expect(answer().notes).toEqual([]);
    await say("what is the maximum speed in Chennai?");
    expect(answer().place.region).toBeNull();
    expect(answer().notes.join()).toContain("Not applied: “Chennai”");
  });

  // Regression: it answered about the one device it was told to leave out.
  it("does not look only at what a question leaves out, and says it was not left out", async () => {
    await say("which scooters have the highest motor temperature apart from ZYPP-DEL-0042?");
    expect(answer()).toMatchObject({ place: { deviceId: null }, notes: ["Not applied: “apart from ZYPP-DEL-0042”. An answer covers every device in its scope."] });
    await say("what is the average speed except Delhi?");
    expect(answer()).toMatchObject({ place: { region: null }, notes: [expect.stringContaining("Not applied")] });
  });

  it("gives a panel behind an answer its own id, so it can be added twice", async () => {
    await say("which scooter is fastest?");
    const from = answer().spec!.id;
    const { id } = messages().at(-1)!;
    useAssistant.getState().showAsPanel(id, ctx());
    expect(lastPreview().spec.id).not.toBe(from);
  });

  it("investigates a saved panel by button and by name, in the scope at the top", async () => {
    const panel = speed();
    useAssistant.getState().investigate(panel.id, ctx([panel]));
    expect(messages()[0]).toMatchObject({ role: "user", text: "Investigate “Speed”" });
    expect(answer()).toMatchObject({ ask: "summary", panelId: panel.id });
    expect(useAssistant.getState().conversation.subject).toEqual({ kind: "panel", panelId: panel.id });
    await say("by region");
    expect(lastPreview()).toMatchObject({ targetId: panel.id, spec: { query: { groupBy: "region" } } });
    await say("explain the speed panel");
    expect(answer()).toMatchObject({ ask: "summary", panelId: panel.id });
  });

  it("offers things to try when it cannot match, and asks when nothing is named", async () => {
    expect(await say("what is the weather?")).toMatchObject({ type: "text", text: expect.stringContaining("I couldn't match “what is the weather?”"), ideas: expect.any(Array) });
    expect(await say("why?")).toMatchObject({ type: "text", text: expect.stringContaining("Which reading") });
  });

  it("keeps the question over a reload, with the moment it was asked", async () => {
    await say("which scooter is fastest?");
    const before = answer();
    await reload();
    await useAssistant.getState().hydrate();
    expect(answer()).toEqual(before);
  });
});

describe("saved conversations", () => {
  const { getState } = { getState: () => useAssistant.getState() };
  const saved = () => (idb.data.get("byteprism.assistant") as { conversations: { title: string }[] }).conversations.map((c) => c.title);
  const two = async () => {
    await say("battery temperature");
    const first = getState().conversation.id;
    getState().newConversation();
    await say("average speed");
    return { first, second: getState().conversation.id };
  };

  it("opens another without losing the open one, and goes on from where it was", async () => {
    const { first, second } = await two();
    getState().openConversation(first);
    expect(getState().conversation).toMatchObject({ id: first, title: "battery temperature" });
    expect(getState().others.map((c) => c.id)).toEqual([second]);
    await say("by region");
    expect(lastPreview().spec.query).toMatchObject({ field: "cell_temp_max_c", groupBy: "region" });
    await reload();
    await getState().hydrate();
    expect(getState().conversation.id).toBe(first);
    expect(getState().others.map((c) => c.id)).toEqual([second]);
  });

  it("does not keep an empty conversation when another is opened", async () => {
    const { first } = await two();
    getState().newConversation();
    getState().openConversation(first);
    expect(getState().others).toHaveLength(1);
  });

  it("renames either kind, and a later message keeps the name", async () => {
    const { first, second } = await two();
    getState().renameConversation(first, "Heat");
    getState().renameConversation(second, "Speed checks");
    await say("by model");
    expect(saved().sort()).toEqual(["Heat", "Speed checks"]);
  });

  it("deletes for good, and starts afresh when it was the open one", async () => {
    const { first, second } = await two();
    getState().deleteConversation(first);
    expect(saved()).toEqual(["average speed"]);
    expect(getState().conversation.id).toBe(second);
    getState().deleteConversation(second);
    expect(getState().conversation.messages).toEqual([]);
    await reload();
    await getState().hydrate();
    expect([getState().conversation.messages, getState().others]).toEqual([[], []]);
  });

  it("drops a reply that arrives after its conversation was deleted or left", async () => {
    const { first, second } = await two();
    const pending = getState().send("coolant temperature", ctx());
    await Promise.resolve();
    getState().deleteConversation(second);
    await pending;
    expect(getState().conversation.messages).toEqual([]);
    expect(getState().busy).toBe(false);
    expect(getState().others.map((c) => c.id)).toEqual([first]);
  });
});
