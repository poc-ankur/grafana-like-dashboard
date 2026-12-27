/**
 * Conversations between visits: the signed-in user's workspace, as their own
 * document and version, so nothing here can touch the saved dashboards.
 */

import { get, set } from "../../../shared/storage/workspace";
import { MAX_CONVERSATIONS, readConversations, type Conversation } from "../domain/conversation";

export const CONVERSATIONS_KEY = "byteprism.assistant";
export const CONVERSATIONS_VERSION = 1;

export interface SavedConversations {
  conversations: Conversation[];
  activeId: string | null;
}

/** Rejects when they could not be read, which is not the same as having none. */
export async function loadConversations(): Promise<SavedConversations> {
  const saved = (await get(CONVERSATIONS_KEY)) as { version?: unknown; activeId?: unknown; conversations?: unknown } | undefined;
  // A newer version than this build knows is left alone rather than guessed at.
  if (saved?.version !== CONVERSATIONS_VERSION) return { conversations: [], activeId: null };
  return { conversations: readConversations(saved.conversations), activeId: typeof saved.activeId === "string" ? saved.activeId : null };
}

export function saveConversations({ conversations, activeId }: SavedConversations): void {
  const kept = conversations
    .filter((c) => c.messages.length > 0)
    .sort((a, b) => b.updatedAt - a.updatedAt)
    .slice(0, MAX_CONVERSATIONS);
  void set(CONVERSATIONS_KEY, { version: CONVERSATIONS_VERSION, activeId, conversations: kept }).catch(() => {});
}
