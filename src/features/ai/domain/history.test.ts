import { describe, expect, it } from "vitest";
import { addUserMessage, emptyConversation, type Conversation } from "./conversation";
import { cleanTitle, groupHistory } from "./history";

const NOW = new Date(2026, 11, 24, 10, 0).getTime();
const at = (title: string, y: number, m: number, d: number, h = 12): Conversation => ({ ...addUserMessage(emptyConversation(), title), updatedAt: new Date(y, m, d, h).getTime() });

describe("groupHistory", () => {
  it("groups by calendar day, newest first, and drops empty groups and conversations", () => {
    const groups = groupHistory([at("older", 2026, 10, 1), at("this morning", 2026, 11, 24, 1), at("last night", 2026, 11, 23, 23), at("later today", 2026, 11, 24, 9), emptyConversation(NOW)], NOW);
    expect(groups.map((g) => [g.label, g.conversations.map((c) => c.title)])).toEqual([
      ["Today", ["later today", "this morning"]],
      ["Yesterday", ["last night"]],
      ["Older", ["older"]],
    ]);
  });
  it("puts a week ago in the last seven days and eight days ago in Older", () => {
    expect(groupHistory([at("a", 2026, 11, 17, 0), at("b", 2026, 11, 16, 23)], NOW).map((g) => g.label)).toEqual(["Previous 7 days", "Older"]);
  });
});

it("cleans a typed name, and keeps the old one when nothing is left", () => {
  expect(cleanTitle("  Battery \n checks ")).toBe("Battery checks");
  expect(cleanTitle("   ")).toBeNull();
  expect(cleanTitle("x".repeat(90))).toHaveLength(60);
});
