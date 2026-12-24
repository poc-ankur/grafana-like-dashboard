/** The guide's practice copy must never cost the user a saved conversation,
 *  also when the assistant has not been opened yet in this visit. */

import { beforeEach, describe, expect, it, vi } from "vitest";
import { addUserMessage, emptyConversation, type Conversation } from "../domain/conversation";

const old: Conversation = addUserMessage(emptyConversation(), "an earlier question");
const save = vi.fn<(state: { conversations: Conversation[] }) => void>();
vi.mock("./conversationStorage", () => ({
  loadConversations: () => Promise.resolve({ conversations: [old], activeId: old.id }),
  saveConversations: save,
}));

const help = {
  answer: () => null,
  byId: (id: string) => ({ topicId: id, lessonId: null, title: "Silent devices", text: "…", more: [], canShow: false }),
  show: () => {},
  start: () => {},
  walk: () => {},
  pick: () => {},
};

async function visit() {
  vi.resetModules();
  // The store reads its own fresh copy of this, so it is registered there.
  (await import("../../../shared/help/appHelp")).registerAppHelp(help);
  return (await import("./assistantStore")).useAssistant;
}
const savedIds = () => save.mock.lastCall![0].conversations.map((c) => c.id);

beforeEach(() => save.mockClear());

describe("saved conversations and practice", () => {
  it("are still there after practice that began before they were read", async () => {
    const store = await visit();
    store.getState().startPractice();
    await store.getState().hydrate(); // a chat step opens the assistant
    expect(store.getState().conversation.messages).toEqual([]);
    store.getState().endPractice();
    expect(store.getState().conversation.id).toBe(old.id);
  });

  it("are read before practice ends, however early that is", async () => {
    const store = await visit();
    store.getState().startPractice();
    store.getState().endPractice();
    await store.getState().hydrate();
    expect(store.getState().conversation.id).toBe(old.id);
  });

  it("are not overwritten by an explanation asked for first", async () => {
    const store = await visit();
    await store.getState().explain("silent");
    expect(savedIds()).toContain(old.id);
  });
});
