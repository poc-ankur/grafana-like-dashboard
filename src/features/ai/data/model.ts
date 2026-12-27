/**
 * The browser's side of /api/assistant. The key lives in that function's
 * environment, never in the bundle.
 *
 * Without a key it answers "not configured", and the app does not ask again
 * until it is reloaded. Any other failure only affects the message it happened to.
 */

import { request as send } from "../../../shared/api/request";
import { parseIntent, type Intent, type ModelRequest } from "../domain/intent";
import { ASSISTANT_URL, meansOff } from "./modelStatus";

export type ModelReply = { kind: "intent"; intent: Intent } | { kind: "off" } | { kind: "failed" };

export async function askModel(request: ModelRequest, signal?: AbortSignal): Promise<ModelReply> {
  const reply = await send<unknown>(ASSISTANT_URL, { method: "POST", body: request, signal });
  if (!reply.ok) return { kind: meansOff(reply.error) ? "off" : "failed" };
  const intent = parseIntent(reply.data);
  return intent ? { kind: "intent", intent } : { kind: "failed" };
}
