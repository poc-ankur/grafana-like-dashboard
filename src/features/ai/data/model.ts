/**
 * The browser's side of /api/assistant, the app's only network call. The key
 * lives in that function's environment, never in the bundle.
 *
 * Without a key it answers 503, and the app does not ask again until it is
 * reloaded. Any other failure only affects the message it happened to.
 */

import { parseIntent, type Intent, type ModelRequest } from "../domain/intent";
import { ASSISTANT_URL } from "./modelStatus";

export type ModelReply = { kind: "intent"; intent: Intent } | { kind: "off" } | { kind: "failed" };

export async function askModel(request: ModelRequest, signal?: AbortSignal): Promise<ModelReply> {
  try {
    const response = await fetch(ASSISTANT_URL, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(request),
      signal,
    });
    if (response.status === 503 || response.status === 404) return { kind: "off" };
    if (!response.ok) return { kind: "failed" };
    const intent = parseIntent(await response.json());
    return intent ? { kind: "intent", intent } : { kind: "failed" };
  } catch {
    return { kind: "failed" };
  }
}
