/**
 * Query client.
 *
 * A thin lifecycle in front of the Worker: one promise per request, cancellable
 * through an AbortSignal, with injected latency and a fault rate so loading and
 * error are genuine async states rather than booleans on a component.
 *
 * The abort path matters more than it looks. Without it, changing a filter
 * twice quickly can let the first response land after the second and paint data
 * that does not match the controls on screen — which is exactly the dishonesty
 * this product is built to avoid.
 *
 * Scheduling: the Worker answers strictly in arrival order, so on a page with
 * a couple of dozen panels a small, important query (the header's reporting
 * share, a KPI tile) used to sit behind every panel posted before it — seconds
 * of staring at a spinner. Requests now wait here and go to the Worker one at
 * a time, "high" priority first, then first-come-first-served. One in flight
 * is deliberate: the Worker is single-threaded, so more would only move the
 * queue somewhere we cannot reorder it.
 */

import type { QueryRequest, QueryResponse, WorkerRequestMessage, WorkerResponseMessage } from "./types";

export interface FaultSettings {
  /** Extra latency range in ms, to make loading states visible and real. */
  latencyMs: [number, number];
  /** Probability 0..1 that a request fails. */
  errorRate: number;
  /** Force every request into one state. Demo control. */
  forced: "error" | "empty" | "slow" | null;
}

export const defaultFaults: FaultSettings = {
  latencyMs: [120, 400],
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

/** If the Worker never answers (a thrown handler posts nothing), give the slot
 *  back after this long so one lost reply cannot freeze every later query. */
export const WATCHDOG_MS = 10_000;
const MAX_IN_FLIGHT = 1;

let worker: Worker | null = null;
let nextId = 1;
let nextSeq = 1;
let inFlight = 0;
const waiting: Waiting[] = [];
const sent = new Map<number, ReturnType<typeof setTimeout>>();
const pending = new Map<number, (response: QueryResponse) => void>();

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
    sent.set(
      next!.id,
      setTimeout(() => release(next!.id), WATCHDOG_MS),
    );
    next!.send();
  }
}

/** Free the Worker slot for a request that has answered (or been given up on). */
function release(id: number): void {
  const timer = sent.get(id);
  if (timer === undefined) return;
  clearTimeout(timer);
  sent.delete(id);
  inFlight--;
  dispatch();
}

/** Test seam: forget all scheduler state and the Worker. */
export function resetQueryClientForTests(): void {
  for (const timer of sent.values()) clearTimeout(timer);
  sent.clear();
  waiting.length = 0;
  pending.clear();
  active.clear();
  inFlight = 0;
  worker = null;
}

function ensureWorker(): Worker {
  if (worker) return worker;
  worker = new Worker(new URL("./worker/query.worker.ts", import.meta.url), { type: "module" });
  worker.onmessage = (event: MessageEvent<WorkerResponseMessage>) => {
    const resolve = pending.get(event.data.id);
    if (resolve) {
      pending.delete(event.data.id);
      resolve(event.data.response);
    }
    // An aborted request's reply still frees the slot, even with no one left to hear it.
    release(event.data.id);
  };
  return worker;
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

export function query(request: QueryRequest, signal?: AbortSignal, options: QueryOptions = {}): Promise<QueryResponse> {
  if (signal?.aborted) return Promise.reject(new AbortError());

  const id = nextId++;
  const w = ensureWorker();
  active.set(id, Date.now());

  return new Promise<QueryResponse>((resolve, reject) => {
    let settled = false;

    const onAbort = () => {
      if (settled) return;
      settled = true;
      active.delete(id);
      pending.delete(id);
      clearTimeout(timer);
      // Not yet sent: drop it from the queue. Already sent: its reply (or the
      // watchdog) frees the slot, so nothing to do here.
      const queued = waiting.findIndex((w) => w.id === id);
      if (queued >= 0) waiting.splice(queued, 1);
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

      if (faults.forced !== "error" && faults.errorRate > 0 && Math.random() < faults.errorRate) {
        finish({
          status: "error",
          error: { code: "worker-fault", message: "The data could not be loaded" },
          tookMs: 0,
        });
        return;
      }

      pending.set(id, finish);
      waiting.push({
        id,
        priority: options.priority ?? "normal",
        seq: nextSeq++,
        send: () => {
          const message: WorkerRequestMessage = { id, request, fault: faults.forced };
          w.postMessage(message);
        },
      });
      dispatch();
    }, latency());
  });
}

/** The options a view's chrome passes to `useQuery` so its small queries are not
 *  stuck behind a page full of panels. */
export const HIGH_PRIORITY: QueryOptions = { priority: "high" };
