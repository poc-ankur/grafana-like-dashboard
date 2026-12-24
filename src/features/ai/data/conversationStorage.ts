/**
 * Conversations between visits: IndexedDB, under their own key and version, so
 * nothing here can touch the saved dashboards. Best-effort, like the dashboard:
 * without IndexedDB the chat still works for the session.
 */

import { get as idbGet, set as idbSet } from "idb-keyval";
import { MAX_CONVERSATIONS, readConversations, type Conversation } from "../domain/conversation";

export const CONVERSATIONS_KEY = "byteprism.assistant";
export const CONVERSATIONS_VERSION = 1;

export interface SavedConversations {
  conversations: Conversation[];
  activeId: string | null;
}

export async function loadConversations(): Promise<SavedConversations> {
  try {
    const saved = (await idbGet(CONVERSATIONS_KEY)) as { version?: unknown; activeId?: unknown; conversations?: unknown } | undefined;
    // A newer version than this build knows is left alone rather than guessed at.
    if (saved?.version !== CONVERSATIONS_VERSION) return { conversations: [], activeId: null };
    return { conversations: readConversations(saved.conversations), activeId: typeof saved.activeId === "string" ? saved.activeId : null };
  } catch {
    return { conversations: [], activeId: null };
  }
}

export function saveConversations({ conversations, activeId }: SavedConversations): void {
  const kept = conversations
    .filter((c) => c.messages.length > 0)
    .sort((a, b) => b.updatedAt - a.updatedAt)
    .slice(0, MAX_CONVERSATIONS);
  try {
    void idbSet(CONVERSATIONS_KEY, { version: CONVERSATIONS_VERSION, activeId, conversations: kept }).catch(() => {});
  } catch {
    // idb-keyval throws synchronously where IndexedDB is missing outright.
  }
}
