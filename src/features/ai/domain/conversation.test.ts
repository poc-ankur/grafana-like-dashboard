import { describe, expect, it } from "vitest";
import { makePanel } from "../../dashboards/domain/panelSpec";
import { MAX_MESSAGES, addReply, addUserMessage, emptyConversation, readConversations, resolveSubject, restorePreview, settlePreview, spokenReply, type Reply } from "./conversation";

const spec = (title = "Speed") => makePanel({ title, viz: "timeseries", stream: "vehicle", field: "speed_kmph" });
const preview = (title?: string, targetId: string | null = null): Reply => ({
  type: "preview", spec: spec(title), range: null, targetId, changes: [], notes: ["Not applied: “red”."], source: "local", status: "open", savedId: null, rangeBefore: null,
});

describe("conversation", () => {
  it("is titled by its first message", () => {
    const c = addUserMessage(addUserMessage(emptyConversation(), "speed"), "by model");
    expect(c.title).toBe("speed");
  });

  it("makes the newest preview the live one and the subject", () => {
    const c = addReply(addReply(emptyConversation(), preview("A")), preview("B"));
    expect(c.liveId).toBe(c.messages[1]!.id);
    expect(resolveSubject(c, [])?.spec.title).toBe("B");
  });

  it("goes back to an earlier preview", () => {
    const c = addReply(addReply(emptyConversation(), preview("A")), preview("B"));
    const back = restorePreview(c, c.messages[0]!.id);
    expect(back.liveId).toBe(c.messages[0]!.id);
    expect(resolveSubject(back, [])?.spec.title).toBe("A");
  });

  it("carries on from the saved panel once a preview is added", () => {
    const c = addReply(emptyConversation(), preview("A"));
    const saved = spec("A");
    const done = settlePreview(c, c.messages[0]!.id, { status: "added", savedId: saved.id, rangeBefore: null });
    expect(done.liveId).toBeNull();
    expect(resolveSubject(done, [saved])).toMatchObject({ targetId: saved.id });
    expect(resolveSubject(done, []), "the panel was deleted").toBeNull();
  });

  it("goes on as a new panel when the one being changed is gone", () => {
    const c = addReply(emptyConversation(), preview("A", "gone"));
    expect(resolveSubject(c, [])?.targetId).toBeNull();
  });

  it("speaks what was not applied, not only the title", () => {
    expect(spokenReply(preview("Speed"))).toBe("Preview ready: Speed. Not applied: “red”.");
  });

  it("keeps a bounded number of messages", () => {
    let c = emptyConversation();
    for (let i = 0; i < MAX_MESSAGES + 5; i++) c = addUserMessage(c, `m${i}`);
    expect(c.messages).toHaveLength(MAX_MESSAGES);
  });
});

describe("readConversations", () => {
  it("round-trips what was stored", () => {
    const c = addReply(addUserMessage(emptyConversation(), "speed"), preview());
    expect(readConversations(JSON.parse(JSON.stringify([c])))).toEqual([c]);
  });

  it("drops an unreadable message, and what pointed at it, but keeps the rest", () => {
    const c = addReply(addUserMessage(emptyConversation(), "speed"), preview());
    const damaged = JSON.parse(JSON.stringify(c)) as { messages: Array<{ reply?: { spec: { viz: string } } }> };
    damaged.messages[1]!.reply!.spec.viz = "hologram";
    const [read] = readConversations([damaged, "nonsense", { id: 1 }]);
    expect(read).toMatchObject({ messages: [{ text: "speed" }], liveId: null, subject: null });
    expect(readConversations([damaged, "nonsense", { id: 1 }])).toHaveLength(1);
    expect(readConversations(undefined)).toEqual([]);
  });
});
