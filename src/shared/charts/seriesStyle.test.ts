import { describe, expect, it } from "vitest";
import { SERIES_DASH, SERIES_TOKENS, STALE_DASH } from "./seriesStyle";

describe("series style", () => {
  it("gives every series colour its own line pattern, none of them the stale one", () => {
    const patterns = SERIES_DASH.map((d) => d.join(" "));
    expect(patterns).toHaveLength(SERIES_TOKENS.length);
    expect(new Set(patterns).size).toBe(patterns.length);
    expect(patterns).not.toContain(STALE_DASH.join(" "));
  });
});
