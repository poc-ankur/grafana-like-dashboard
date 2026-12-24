/** The promise behind later tips: rare, relevant, never repeated, and stoppable. */

import { describe, expect, it } from "vitest";
import { tipFor, TIPS, type TipState } from "./tips";

const fresh: TipState = { off: false, done: [], shownThisVisit: false };

describe("tipFor", () => {
  it("waits until the user has done it by hand several times", () => {
    expect(tipFor("range-changed", 2, fresh, false)).toBeNull();
    expect(tipFor("range-changed", 3, fresh, false)?.feature).toBe("type-to-move");
  });

  it("says nothing more once one has been shown in this visit", () => {
    expect(tipFor("panel-hidden", 1, { ...fresh, shownThisVisit: true }, false)).toBeNull();
  });

  it("never mentions a feature already used, or a tip already shown", () => {
    expect(tipFor("panel-hidden", 1, { ...fresh, done: ["show-here"] }, false)).toBeNull();
  });

  it("says nothing at all once turned off", () => {
    for (const t of TIPS) expect(tipFor(t.moment, 99, { ...fresh, off: true }, false)).toBeNull();
  });

  it("does not offer a keyboard shortcut on a touch screen", () => {
    expect(tipFor("view-changed", 9, fresh, true)).toBeNull();
    expect(tipFor("view-changed", 9, fresh, false)?.feature).toBe("command-list");
  });
});
