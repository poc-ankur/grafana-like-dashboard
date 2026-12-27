/**
 * The only place the browser calls the API (src/architecture.test.ts checks).
 *
 * It never throws: the answer is the data or an ApiError, so a caller cannot
 * forget that a request can fail. Reads are tried twice when the server was
 * briefly not there. Anything that changes something is sent once, because the
 * first try may have worked even though its reply was lost.
 */

import { errorFromReply, errorWithoutReply, isPassing, type ApiError } from "./apiError";
import { sessionExpired } from "./sessionStatus";

export type ApiResult<T> = { ok: true; data: T } | { ok: false; error: ApiError };

export interface RequestOptions {
  method?: "GET" | "POST" | "PUT";
  /** Sent as JSON. */
  body?: unknown;
  signal?: AbortSignal;
  /** Covers every try together. Reads have one by default. Writes do not: giving
   *  up on a save says nothing about whether it was stored. */
  timeoutMs?: number;
  /** Lets a small request finish after the tab is closed. */
  keepalive?: boolean;
}

export const READ_TIMEOUT_MS = 15_000;
/** Random within this, so a page of panels does not come back all at once. */
export const RETRY_WAIT_MS: readonly [number, number] = [300, 900];

/** Browsers refuse a kept-alive body above 64 KB. */
const KEEPALIVE_MAX = 60_000;

const wait = (ms: number, signal: AbortSignal) =>
  new Promise<void>((resolve) => {
    const done = () => {
      clearTimeout(timer);
      signal.removeEventListener("abort", done);
      resolve();
    };
    const timer = setTimeout(done, ms);
    signal.addEventListener("abort", done);
  });

export async function request<T>(url: string, options: RequestOptions = {}): Promise<ApiResult<T>> {
  const { method = "GET", signal, keepalive } = options;
  const reading = method === "GET";
  const timeoutMs = options.timeoutMs ?? (reading ? READ_TIMEOUT_MS : null);
  const body = options.body === undefined ? undefined : JSON.stringify(options.body);

  const stop = new AbortController();
  let timedOut = false;
  const cancel = () => stop.abort();
  if (signal?.aborted) cancel();
  signal?.addEventListener("abort", cancel);
  const timer =
    timeoutMs === null
      ? undefined
      : setTimeout(() => {
          timedOut = true;
          stop.abort();
        }, timeoutMs);
  const stopped = (): ApiResult<T> => ({ ok: false, error: errorWithoutReply(timedOut ? "timeout" : "cancelled") });

  async function once(): Promise<ApiResult<T>> {
    let response: Response;
    try {
      response = await fetch(url, {
        method,
        signal: stop.signal,
        ...(body === undefined ? {} : { headers: { "content-type": "application/json" }, body }),
        ...(keepalive && (body?.length ?? 0) < KEEPALIVE_MAX ? { keepalive: true } : {}),
      });
    } catch {
      return stop.signal.aborted ? stopped() : { ok: false, error: errorWithoutReply("offline") };
    }
    let reply: unknown;
    try {
      reply = await response.json();
    } catch {
      if (stop.signal.aborted) return stopped();
      // A refusal still means what its status says, whatever came with it.
      return { ok: false, error: response.ok ? errorWithoutReply("bad-reply", response.status) : errorFromReply(response.status, null) };
    }
    return response.ok ? { ok: true, data: reply as T } : { ok: false, error: errorFromReply(response.status, reply) };
  }

  try {
    if (stop.signal.aborted) return stopped();
    let result = await once();
    if (reading && !result.ok && isPassing(result.error)) {
      const [least, most] = RETRY_WAIT_MS;
      await wait(least + Math.random() * (most - least), stop.signal);
      if (stop.signal.aborted) return stopped();
      result = await once();
    }
    // A wrong password is a 401 as well, and says nothing about the session.
    if (!result.ok && result.error.code === "signed_out") sessionExpired();
    return result;
  } finally {
    clearTimeout(timer);
    signal?.removeEventListener("abort", cancel);
  }
}
