import { describe, expect, it } from "vitest";
import { makeSeries, makeStaleSeries } from "../../test/factories";
import { thresholdText, tooltipRows, withAlpha } from "./chartText";

describe("chart text", () => {
  it("says a missing reading rather than showing a number for it", () => {
    const rows = tooltipRows([makeSeries({ label: "A" }), makeSeries({ label: "B" })], [41.25, null], "°C");
    expect(rows[0]!.text).toContain("41.3");
    expect(rows[1]!.text).toBe("no reading");
  });

  it("marks a stale series' value as stale", () => {
    expect(tooltipRows([makeStaleSeries()], [50])[0]!.text).toBe("50 (stale)");
  });

  it("names a threshold line's level", () => {
    expect(thresholdText({ value: 55, level: "warn" }, "°C")).toBe("warn 55 °C");
    expect(thresholdText({ value: 62, level: "crit" })).toBe("crit 62");
  });

  it("adds opacity to a hex token and clears anything it cannot read", () => {
    expect(withAlpha("#ea5a0a", 0.2)).toBe("#ea5a0a33");
    expect(withAlpha("rgb(1, 2, 3)", 0.2)).toBe("transparent");
  });
});
