/**
 * The prompts from the AI experience review (docs/ai-assistant-plan.md §2), run
 * through the whole parser. Each one used to add an unrelated panel or lose
 * part of the request without a word; every case here is one of those.
 */

import { beforeEach, describe, expect, it, vi } from "vitest";
import { answerClarification, parsePrompt, type ParseResult } from "./providers";

const ask = (prompt: string, fleetId = "zypp-del") => parsePrompt(prompt, { fleetId, range: "6h" });

function panel(out: ParseResult) {
  if (out.kind !== "panel") throw new Error(`expected a panel, got ${out.kind}`);
  return out;
}
function clarify(out: ParseResult) {
  if (out.kind !== "clarify") throw new Error(`expected a question, got ${out.kind}`);
  return out;
}
const notes = (out: ParseResult) => (out.kind === "panel" ? out.repairs.map((r) => r.note).join(" | ") : "");

const fetchMock = vi.fn();
beforeEach(() => {
  fetchMock.mockReset().mockResolvedValue(new Response('{"code":"not_configured"}', { status: 503 }));
  vi.stubGlobal("fetch", fetchMock);
});

describe("text that is not a request for a panel", () => {
  it.each(["hello", "what can you do?", "undo that", "is anything wrong with my fleet?", "asdf qwerty"])("%s adds nothing", async (prompt) => {
    expect((await ask(prompt)).kind).toBe("refuse");
  });

  it.each(["delete the speed panel", "make it a bar chart", "now split that by region", "make the speed panel a table"])(
    "%s says that changing panels is not available, without calling the model",
    async (prompt) => {
      const out = await ask(prompt);
      expect(out.kind === "refuse" && out.reason).toMatch(/can't change or delete/i);
      expect(fetchMock).not.toHaveBeenCalled();
    },
  );

  it.each(["update failures by cohort", "make a bar chart of speed", "show this week's speed"])("%s is still a panel", async (prompt) => {
    expect((await ask(prompt)).kind).toBe("panel");
  });

  it("still forgives a typo", async () => {
    expect(panel(await ask("moter temperature")).spec.query.field).toBe("motor_temp_c");
  });
});

describe("every part of a request is applied or reported", () => {
  it("averages when asked for an average, as a single number when asked for now", async () => {
    const { spec } = panel(await ask("what is the average battery temperature right now?"));
    expect(spec).toMatchObject({ viz: "stat", query: { field: "cell_temp_max_c", aggregation: "avg" } });
  });

  it("keeps grouping, chart type and cohort on a saved example", async () => {
    const { spec } = panel(await ask("battery temperature by region as a bar chart for cohort B"));
    expect(spec).toMatchObject({ viz: "bar", query: { groupBy: "region", cohort: "B" } });
    expect(spec.title).toMatch(/cohort B/);
  });

  it("does not ask which temperature when the request names one", async () => {
    const { spec } = panel(await ask("max cell temperature by model"));
    expect(spec.query).toMatchObject({ field: "cell_temp_max_c", aggregation: "max", groupBy: "model" });
  });

  it("asks which reading to chart when two are compared", async () => {
    const out = clarify(await ask("compare battery temperature and motor temperature"));
    expect(out.options.map((o) => o.field)).toEqual(["cell_temp_max_c", "motor_temp_c"]);
  });

  it("reports a place and a vehicle type it cannot apply", async () => {
    const said = notes(await ask("speed on trucks from Delhi"));
    expect(said).toMatch(/Not applied: “Delhi”/);
    expect(said).toMatch(/Not applied: “trucks”/i);
  });

  it("does not object to trucks on a truck project, and reads the trucks' own speed", async () => {
    const out = panel(await ask("speed of trucks", "haul-trk"));
    expect(out.spec.query.stream).toBe("haul_trip");
    expect(out.repairs).toEqual([]);
  });

  it.each(["speed for the last 3 days", "speed yesterday", "speed over the last month"])("reports a time range it does not have: %s", async (prompt) => {
    const out = panel(await ask(prompt));
    expect(out.range).toBeUndefined();
    expect(notes(out)).toMatch(/Not applied: .*Time ranges are/);
  });

  it("does not read '15 min' as a minimum", async () => {
    const out = panel(await ask("motor temperature for the last 15 min"));
    expect(out).toMatchObject({ range: "15m", spec: { query: { aggregation: "avg" } } });
  });

  it("says a panel cannot explain a cause", async () => {
    const out = panel(await ask("why are so many devices offline?"));
    expect(out.spec.query.field).toBe("devices_offline");
    expect(notes(out)).toMatch(/not the cause/);
  });

  it("says when the project never sends the reading", async () => {
    expect(notes(await ask("ingest rate by stream"))).toMatch(/doesn't send/);
  });
});

describe("questions back to the user", () => {
  it("never offers a reading this project does not send", async () => {
    const scooter = clarify(await ask("show temperature"));
    expect(scooter.options.map((o) => o.stream)).not.toContain("j1939_engine");
    expect(scooter.options.map((o) => o.stream)).not.toContain("bess");
    expect(clarify(await ask("show temperature", "haul-trk")).options.map((o) => o.stream)).toContain("j1939_engine");
  });

  it("asks which temperature is overheating instead of listing battery charge", async () => {
    const out = clarify(await ask("which devices are overheating?"));
    expect(out.options.every((o) => /temp/.test(o.field))).toBe(true);
    const chosen = panel(answerClarification(out, out.options[0]!, "which devices are overheating?", { fleetId: "zypp-del", range: "6h" }));
    expect(chosen.spec.viz).toBe("table");
    expect(notes(chosen)).toMatch(/Not applied: “overheating”/);
  });

  it("keeps the rest of the request when a choice is made", async () => {
    const prompt = "max temperature by model as a table for cohort B over the last 24 hours";
    const out = clarify(await ask(prompt));
    const motor = out.options.find((o) => o.field === "motor_temp_c")!;
    const chosen = panel(answerClarification(out, motor, prompt, { fleetId: "zypp-del", range: "6h" }));
    expect(chosen).toMatchObject({
      range: "24h",
      spec: { viz: "table", query: { field: "motor_temp_c", aggregation: "max", groupBy: "model", cohort: "B" }, meta: { prompt } },
    });
  });
});

it("maps temperature as temperature, not battery charge", async () => {
  expect(panel(await ask("battery temperature on a map")).spec).toMatchObject({ viz: "map", query: { field: "cell_temp_max_c" } });
});
