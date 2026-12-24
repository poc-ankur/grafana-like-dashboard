/** Answers against the real data worker: every figure said is recounted here
 *  from the rows or points the worker returned. */

import { describe, expect, it } from "vitest";
import { makePanel, type PanelSpec } from "../../dashboards/domain/panelSpec";
import { getField } from "../../../shared/catalog/streams";
import { handle } from "../../../shared/query/worker/query.worker";
import type { QueryResponse } from "../../../shared/query/types";
import { answerRequest, answerWords, emptyWords, moment, nextQuestions, offlinePanel, panelForAnswer, readsDevices, scopeWords, type AskedOf } from "./answer";
import { readQuestion, type Ask } from "./question";

type Ok = Extract<QueryResponse, { status: "ok" }>;
const NOW = Date.now();
const place = { fleetId: "zypp-del", region: null, deviceId: null, range: "6h" as const };
const heat = makePanel({ title: "Battery temperature", viz: "timeseries", stream: "battery", field: "cell_temp_max_c", aggregation: "avg" });

function asked(ask: Ask, spec: PanelSpec | null = heat, over: Partial<AskedOf> = {}): AskedOf {
  return { ask, spec: spec && ask !== "summary" ? panelForAnswer(ask, spec, null) : spec, place, asOf: NOW, ...over };
}
function run(a: AskedOf) {
  const result = handle(answerRequest(a), null);
  if (result.status !== "ok") throw new Error(JSON.stringify(result));
  return { result, words: answerWords(a, result), text: answerWords(a, result).lines.join(" ") };
}
const n = (v: number) => v.toLocaleString("en-US");

describe("figures", () => {
  it("counts the devices over each limit, states the limit, and leaves silent ones out", () => {
    const { result, words, text } = run(asked("over"));
    const live = result.rows.filter((r) => !r.stale);
    const { warnAbove, critAbove } = getField("battery", "cell_temp_max_c")!;
    expect(result.rows).toHaveLength(1200);
    expect(text).toContain(`${n(live.filter((r) => r.value >= warnAbove!).length)} of the ${n(live.length)} reporting devices are at or above the warning limit of ${warnAbove!.toFixed(1)} °C`);
    expect(text).toContain(`${n(live.filter((r) => r.value >= critAbove!).length)} are at or above the critical limit of ${critAbove!.toFixed(1)} °C`);
    expect(words.leftOut).toBe(`${1200 - live.length} of 1,200 devices are not reporting and are left out.`);
    expect(words.items[0]).toEqual({ label: expect.any(String), value: `${Math.max(...live.map((r) => r.value)).toFixed(1)} °C`, level: "crit" });
  });

  it("says when a reading has no limit instead of choosing one", () => {
    const { text } = run(asked("over", makePanel({ title: "Speed", viz: "timeseries", stream: "vehicle", field: "speed_kmph" })));
    expect(text).toMatch(/^No limit is set for Speed.*is highest at/);
  });

  it("ranks by the latest live reading", () => {
    for (const ask of ["highest", "lowest"] as const) {
      const { result, words } = run(asked(ask));
      const values = result.rows.filter((r) => !r.stale).map((r) => r.value).sort((a, b) => (ask === "highest" ? b - a : a - b));
      expect(words.items.map((i) => i.value)).toEqual(values.slice(0, 5).map((v) => `${v.toFixed(1)} °C`));
    }
  });

  it("gives a level as the chart's own last, lowest and highest points", () => {
    const { result, text } = run(asked("level"));
    const values = result.series[0]!.points.map(([, v]) => v);
    expect(text).toContain(`the average is ${values.at(-1)!.toFixed(1)} °C`);
    expect(text).toContain(`from ${Math.min(...values).toFixed(1)} °C to ${Math.max(...values).toFixed(1)} °C`);
  });

  it("says when a limit was first crossed and never claims a cause", () => {
    const { result, text } = run(asked("why"));
    const first = Math.min(...result.series.flatMap((s) => s.points.filter(([, v]) => v >= 55).slice(0, 1).map(([t]) => t)));
    expect(text).toContain(moment(first, NOW));
    expect(text).toContain("It doesn't say what caused it.");
  });

  it("counts alerts per device rather than averaging a yes or no", () => {
    const { result, text } = run(asked("highest", makePanel({ title: "Low battery alerts", viz: "timeseries", stream: "alerts", field: "low_soc", aggregation: "sum" })));
    const live = result.rows.filter((r) => !r.stale);
    expect(text).toBe(`Low battery alert: ${live.filter((r) => r.value >= 1).length} of ${n(live.length)} reporting devices.`);
  });

  it("counts states, and they add up", () => {
    const { result, words } = run(asked("level", makePanel({ title: "Mode", viz: "stateTimeline", stream: "vehicle", field: "mode" })));
    const sum = words.items.reduce((acc, i) => acc + Number(i.value.replace(/\D/g, "")), 0);
    expect(sum).toBe(result.rows.filter((r) => !r.stale).length);
  });

  it("counts who is reporting, and health, over every device", () => {
    const silent = run(asked("silent", null));
    const quiet = silent.result.rows.filter((r) => r.stale).length;
    expect(silent.text).toBe(`${n(1200 - quiet)} of 1,200 devices are reporting; ${quiet} are not.`);
    const health = run(asked("health", null));
    expect(health.words.items.reduce((acc, i) => acc + Number(i.value.replace(/\D/g, "")), 0)).toBe(1200);
  });

  it("explains a panel from the same query the panel makes", () => {
    const { result, text } = run(asked("summary"));
    expect(text).toContain(`ending at ${result.series[0]!.points.at(-1)![1].toFixed(1)} °C`);
    expect(readsDevices(asked("summary", makePanel({ title: "x", viz: "donut", stream: "battery", field: "cell_temp_max_c" })))).toBe(true);
  });
});

describe("the same answer later", () => {
  // Regression: silence was judged from the clock, so a question reopened an
  // hour later counted every device as not reporting.
  it.each(["over", "level", "silent", "why"] as const)("recomputes “%s” to the same words", (ask) => {
    const old = asked(ask, heat, { asOf: NOW - 3 * 3_600_000 });
    const first = run(old);
    expect(run(old).words).toEqual(first.words);
    expect(first.result.freshness.staleCount).toBeLessThan(200);
  });

  it("never reads later than the clock", () => {
    const ahead = handle({ ...answerRequest(asked("over")), asOf: NOW + 86_400_000, to: NOW + 86_400_000 }, null) as Ok;
    expect(Math.max(...ahead.rows.map((r) => r.lastAt))).toBeLessThanOrEqual(Date.now());
  });
});

describe("when there are no figures", () => {
  const result = (rows: Ok["rows"], total: number): Ok => ({ status: "ok", rows, series: [], freshness: { lastAt: NOW - 3_600_000, expectedEverySec: 10, stale: true, staleCount: total, totalCount: total }, tookMs: 1 });

  it("says every device is silent, with the last reading's time and no value", () => {
    for (const ask of ["over", "level", "summary"] as const) {
      const { lines, items } = answerWords(asked(ask), result([], 12));
      expect(lines).toEqual([`None of the 12 devices is reporting, so there is no current answer. The last reading came at ${moment(NOW - 3_600_000, NOW)}.`]);
      expect(items).toEqual([]);
    }
  });

  it("words the three empties apart, and none as zero", () => {
    const words = (["no-devices", "no-data-in-range", "never-reported"] as const).map((r) => emptyWords(r, asked("level")));
    expect(new Set(words).size).toBe(3);
    expect(words[1]).toContain("different from zero");
    expect(words[2]).toContain("never sends");
  });
});

describe("around the answer", () => {
  it("names its scope and window", () => {
    expect(scopeWords(asked("level", heat, { place: { ...place, region: "Delhi NCR", range: "24h" } }))).toMatch(/ · Delhi NCR · last 24h$/);
  });

  it("offers next questions that are read as what they say", () => {
    for (const ask of ["over", "highest", "level", "why"] as const) {
      const next = nextQuestions(asked(ask));
      expect(next.length).toBeGreaterThan(0);
      for (const q of next) expect(readQuestion(q)?.ask, q).not.toBe(q.includes("region") ? undefined : ask);
    }
  });

  it("has a panel for silent devices only where one would hold data", () => {
    expect(offlinePanel("zypp-del")).not.toBeNull();
    expect(offlinePanel("bytebeam-cloud")).toBeNull();
  });

  it("dates a moment from another day", () => {
    expect(moment(NOW, NOW)).toMatch(/^\d\d:\d\d$/);
    expect(moment(NOW - 2 * 86_400_000, NOW)).toMatch(/^\d+ \w+, \d\d:\d\d$/);
  });
});
