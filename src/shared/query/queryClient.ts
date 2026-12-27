/**
 * Query client.
 *
 * A thin lifecycle in front of GET /api/query: one promise per request,
 * cancellable through an AbortSignal, with a fault switch so loading and error
 * can be seen on demand.
 *
 * The abort path matters more than it looks. Without it, changing a filter
 * twice quickly can let the first response land after the second and paint data
 * that does not match the controls on screen — which is exactly the dishonesty
 * this product is built to avoid.
 *
 * Scheduling: requests wait here and go out a few at a time, "high" priority
 * first, then first-come-first-served, so the small queries a view's chrome
 * depends on are not stuck behind a page full of panels.
 */

import { errorWithoutReply, type ApiError } from "../api/apiError";
import { errorCopy } from "../api/errorCopy";
import { request as send } from "../api/request";
import { loadedCatalogVersion } from "../catalog/snapshot";
import { decodeResponse, queryUrl, type WireResponse } from "./wire";
import type { QueryRequest, QueryResponse } from "./types";

export interface FaultSettings {
  /** Extra latency range in ms, to make loading states visible on demand. */
  latencyMs: [number, number];
  /** Probability 0..1 that a request fails. */
  errorRate: number;
  /** Force every request into one state. Demo control. */
  forced: "error" | "empty" | "slow" | null;
}

export const defaultFaults: FaultSettings = {
  latencyMs: [0, 0],
  errorRate: 0,
  forced: null,
};

let faults: FaultSettings = { ...defaultFaults };

export function setFaults(next: Partial<FaultSettings>): void {
  faults = { ...faults, ...next };
}

export function getFaults(): FaultSettings {
  return faults;
}

export type QueryPriority = "high" | "normal";

export interface QueryOptions {
  /** "high" is for the small queries a view's own chrome (header dial, KPI
   *  tiles) depends on; panels are "normal". */
  priority?: QueryPriority;
}

interface Waiting {
  id: number;
  priority: QueryPriority;
  seq: number;
  send: () => void;
}

/** A request unanswered this long, second try included, is abandoned and
 *  reported as an error. */
export const WATCHDOG_MS = 15_000;
/** A browser opens about this many connections to one host anyway. */
export const MAX_IN_FLIGHT = 6;

let nextId = 1;
let nextSeq = 1;
let inFlight = 0;
const waiting: Waiting[] = [];

/**
 * Queries asked for and not yet answered or aborted, by when they were asked.
 * The live ticker reads this: it moves every panel's query window, which aborts
 * and re-queues whatever has not been answered, so ticking while the board is
 * still loading cancels the queries at the back of the line before they get a
 * turn, and on a slow machine they never load. See busyQueryCount.
 */
const active = new Map<number, number>();

/** A query unanswered this long is treated as lost, so one lost reply cannot
 *  stop the live updates for good. */
export const BUSY_MAX_AGE_MS = 15_000;

/** How many queries are still outstanding (and not lost). */
export function busyQueryCount(): number {
  const now = Date.now();
  let count = 0;
  for (const askedAt of active.values()) if (now - askedAt < BUSY_MAX_AGE_MS) count++;
  return count;
}

function dispatch(): void {
  while (inFlight < MAX_IN_FLIGHT && waiting.length > 0) {
    let best = 0;
    for (let i = 1; i < waiting.length; i++) {
      const a = waiting[i]!;
      const b = waiting[best]!;
      if ((a.priority === "high" && b.priority !== "high") || (a.priority === b.priority && a.seq < b.seq)) best = i;
    }
    const [next] = waiting.splice(best, 1);
    inFlight++;
    next!.send();
  }
}

/** Test seam: forget all scheduler state. */
export function resetQueryClientForTests(): void {
  waiting.length = 0;
  active.clear();
  inFlight = 0;
}

/** Deterministic-ish jitter so repeated runs feel alive without being random per render. */
function latency(): number {
  const [lo, hi] = faults.latencyMs;
  const base = lo + Math.random() * (hi - lo);
  return faults.forced === "slow" ? base + 2400 : base;
}

export class AbortError extends Error {
  constructor() {
    super("aborted");
    this.name = "AbortError";
  }
}

const failure = (message: string): QueryResponse => ({ status: "error", error: { code: "server-fault", message }, tookMs: 0 });

function requestFailure(error: ApiError): QueryResponse {
  const { heading, body } = errorCopy(error);
  return { status: "error", error: { code: error.kind === "bad-request" ? "bad-request" : "server-fault", heading, message: body }, tookMs: 0 };
}

async function fetchResponse(request: QueryRequest, signal: AbortSignal): Promise<QueryResponse> {
  const reply = await send<WireResponse>(queryUrl(request, loadedCatalogVersion()), { signal, timeoutMs: WATCHDOG_MS });
  if (!reply.ok) return requestFailure(reply.error);
  try {
    return decodeResponse(reply.data);
  } catch {
    return requestFailure(errorWithoutReply("bad-reply"));
  }
}

export function query(request: QueryRequest, signal?: AbortSignal, options: QueryOptions = {}): Promise<QueryResponse> {
  if (signal?.aborted) return Promise.reject(new AbortError());

  const id = nextId++;
  active.set(id, Date.now());

  return new Promise<QueryResponse>((resolve, reject) => {
    let settled = false;
    const transport = new AbortController();

    const onAbort = () => {
      if (settled) return;
      settled = true;
      active.delete(id);
      clearTimeout(timer);
      // Not yet sent: drop it from the queue. Already sent: cancelling the
      // fetch gives the slot back.
      const queued = waiting.findIndex((w) => w.id === id);
      if (queued >= 0) waiting.splice(queued, 1);
      transport.abort();
      reject(new AbortError());
    };
    signal?.addEventListener("abort", onAbort, { once: true });

    const finish = (response: QueryResponse) => {
      if (settled) return;
      settled = true;
      active.delete(id);
      signal?.removeEventListener("abort", onAbort);
      resolve(response);
    };

    const timer = setTimeout(() => {
      if (settled) return;
      if (faults.forced === "error") {
        finish(failure("This error was triggered by a demo control."));
        return;
      }
      if (faults.forced === "empty") {
        finish({ status: "empty", reason: "no-data-in-range", tookMs: 0 });
        return;
      }
      if (faults.errorRate > 0 && Math.random() < faults.errorRate) {
        finish(failure("The data could not be loaded"));
        return;
      }

      waiting.push({
        id,
        priority: options.priority ?? "normal",
        seq: nextSeq++,
        send: () => {
          void fetchResponse(request, transport.signal).then((response) => {
            inFlight--;
            finish(response);
            dispatch();
          });
        },
      });
      dispatch();
    }, latency());
  });
}

/** The options a view's chrome passes to `useQuery` so its small queries are not
 *  stuck behind a page full of panels. */
export const HIGH_PRIORITY: QueryOptions = { priority: "high" };
