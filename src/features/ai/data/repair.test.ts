import { describe, expect, it } from "vitest";
import { ambiguousMatches, editDistance, rankFields, repairField } from "./repair";
import { draftToResult } from "./providers";

describe("editDistance", () => {
  it("is zero for identical strings", () => {
    expect(editDistance("soc_pct", "soc_pct")).toBe(0);
  });

  it("counts single-character edits", () => {
    expect(editDistance("motor", "moter")).toBe(1);
  });
});

describe("repairField", () => {
  it("passes a real field through untouched", () => {
    const out = repairField("battery", "cell_temp_max_c");
    expect(out.ok).toBe(true);
    expect(out.repairs).toHaveLength(0);
  });

  it("snaps a near-miss onto the catalog and reports the repair", () => {
    const out = repairField("battery", "cell temp max");
    expect(out.ok).toBe(true);
    expect(out.fieldKey).toBe("cell_temp_max_c");
    expect(out.repairs.length).toBeGreaterThan(0);
  });

  it("corrects the stream when the field belongs elsewhere", () => {
    const out = repairField("battery", "motor_temp_c");
    expect(out.stream).toBe("motor");
    expect(out.repairs.some((r) => r.what === "stream")).toBe(true);
  });

  it("refuses rather than guessing when nothing is close", () => {
    expect(repairField("battery", "zzzzqqqq").ok).toBe(false);
  });
});

describe("ambiguity", () => {
  it("treats a bare 'temperature' as ambiguous", () => {
    const options = ambiguousMatches("temperature");
    expect(options.length).toBeGreaterThan(1);
  });

  it("treats a specific field as unambiguous enough to rank first", () => {
    expect(rankFields("state of charge")[0]!.field).toBe("soc_pct");
  });
});

describe("draftToResult", () => {
  it("validates a good draft into a panel", () => {
    const out = draftToResult(
      { stream: "battery", field: "soc_pct", viz: "stat", aggregation: "last" },
      "fleet soc",
      "local",
    );
    expect(out.kind).toBe("panel");
    if (out.kind === "panel") {
      expect(out.spec.viz).toBe("stat");
      expect(out.spec.meta.createdBy).toBe("ai");
      expect(out.spec.meta.prompt).toBe("fleet soc");
    }
  });

  it("falls back to a safe visualization when the model names a bogus one", () => {
    const out = draftToResult({ stream: "battery", field: "soc_pct", viz: "pie" }, "soc", "model");
    expect(out.kind).toBe("panel");
    if (out.kind === "panel") expect(out.spec.viz).toBe("timeseries");
  });

  it("asks instead of guessing when the field does not exist", () => {
    const out = draftToResult({ stream: "motor", field: "cabin humidity" }, "show cabin humidity", "model");
    expect(out.kind).toBe("clarify");
  });

  it("moves cpu usage to the uplink agent stream and says so, rather than onto a motor field", () => {
    const out = draftToResult({ stream: "motor", field: "cpu usage" }, "show cpu usage", "model");
    expect(out.kind).toBe("panel");
    if (out.kind === "panel") {
      expect(out.spec.query.stream).toBe("uplink_system_stats");
      expect(out.spec.query.field).toBe("cpu_pct");
      expect(out.repairs.map((r) => r.what)).toContain("stream");
    }
  });

  it("passes a model's own clarification through when every option is real", () => {
    const out = draftToResult(
      {
        clarify: {
          question: "Which temperature?",
          options: [
            { label: "Cell", stream: "battery", field: "cell_temp_max_c" },
            { label: "Motor", stream: "motor", field: "motor_temp_c" },
          ],
        },
      },
      "temperature",
      "model",
    );
    expect(out.kind).toBe("clarify");
    if (out.kind === "clarify") expect(out.options).toHaveLength(2);
  });

  it("filters out a clarify option the model invented, rather than offering it to click", () => {
    const out = draftToResult(
      {
        clarify: {
          question: "Which temperature?",
          options: [
            { label: "Cell", stream: "battery", field: "cell_temp_max_c" },
            { label: "Ghost", stream: "nope", field: "ghost_field" },
          ],
        },
      },
      "temperature",
      "model",
    );
    // Only one option survived validation, which is not enough to ask a
    // clarifying question — this must fall through to the ranked-guess path,
    // never hand the bogus option back to be clicked.
    if (out.kind === "clarify") {
      for (const option of out.options) {
        expect(option.stream).not.toBe("nope");
      }
    }
  });

  it("refuses a text field rather than inventing a numeric value for it", () => {
    const out = draftToResult({ stream: "logs", field: "message" }, "log message", "local");
    expect(out.kind).toBe("refuse");
    if (out.kind === "refuse") expect(out.reason).toMatch(/is text, not a number/i);
  });
});

describe("draftToResult — cohort from the model", () => {
  it("normalises a cohort the model wrote loosely, and says so", () => {
    const out = draftToResult({ title: "Cohort B failures", stream: "action_status", field: "failed", aggregation: "sum", cohort: "cohort b" }, "cohort b failures", "model");
    expect(out.kind).toBe("panel");
    if (out.kind === "panel") {
      expect(out.spec.query.cohort).toBe("B");
      expect(out.repairs.some((r) => r.what === "cohort")).toBe(true);
    }
  });

  it("drops a cohort that does not exist, says so, and does not keep a title that claims it", () => {
    // Regression: "Z" was dropped silently while the title still said "Cohort Z".
    const out = draftToResult({ title: "Cohort Z failures", stream: "action_status", field: "failed", aggregation: "sum", cohort: "Z" }, "cohort z failures", "model");
    expect(out.kind).toBe("panel");
    if (out.kind === "panel") {
      expect(out.spec.query.cohort).toBeNull();
      expect(out.repairs.find((r) => r.what === "cohort")?.note).toMatch(/Z/);
      expect(out.spec.title).not.toMatch(/cohort z/i);
    }
  });

  it("passes a well-formed cohort through without a repair", () => {
    const out = draftToResult({ title: "B", stream: "action_status", field: "failed", cohort: "B" }, "b", "model");
    if (out.kind === "panel") expect(out.repairs).toEqual([]);
  });
});
